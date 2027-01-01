import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId } from "./business-context";
import { HttpError } from "./errors";
import {
  attachmentSelect,
  popupTask,
  notifyTaskParticipants,
} from "./task-popup-service";

const MAX = 3 * 1024 * 1024;
export async function uploadTaskFile(req: Request, u: User) {
  if (!req.headers.get("content-type")?.includes("multipart/form-data"))
    throw new HttpError(415, "Multipart form required");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "Choose a file");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX + 65536) {
      await reader.cancel();
      throw new HttpError(413, "Maximum file size is 3 MB");
    }
    chunks.push(value);
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { "Content-Type": req.headers.get("content-type")! },
  }).formData();
  const task = await popupTask(u, form.get("taskId"), true);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX)
    throw new HttpError(400, "Choose a nonempty file up to 3 MB");
  const types: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    pdf: "application/pdf",
    txt: "text/plain",
    csv: "text/csv",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  const mime = types[file.name.split(".").at(-1)?.toLowerCase() ?? ""];
  if (!mime) throw new HttpError(400, "Use PNG, JPG, PDF, TXT, CSV, or DOCX");
  const name = file.name
    .split(/[\\/]/)
    .at(-1)!
    .replace(/[\r\n\x00-\x1F]/g, "")
    .slice(0, 180);
  if (!name) throw new HttpError(400, "File name is required");
  return db.$transaction(async (tx) => {
    // Serialize per task so concurrent uploads cannot bypass the file-count limit.
    const lock = await tx.task.updateMany({
      where: { id: task.id, archived: false },
      data: { updatedAt: new Date() },
    });
    if (!lock.count)
      throw new HttpError(409, "Restore this task before uploading");
    if ((await tx.taskAttachment.count({ where: { taskId: task.id } })) >= 50)
      throw new HttpError(400, "Keep at most 50 attachments per task");
    const attachment = await tx.taskAttachment.create({
      data: {
        taskId: task.id,
        name,
        mime,
        size: file.size,
        uploadedBy: u.id,
        bytes: Buffer.from(await file.arrayBuffer()),
      },
      select: attachmentSelect,
    });
    await notifyTaskParticipants(tx, u, task, "added an attachment");
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        entityId: task.id,
        center: task.center,
        action: "Attachment added",
        details: name,
      },
    });
    return attachment;
  });
}
export async function downloadTaskFile(id: string, u: User, preview = false) {
  const file = await db.taskAttachment.findUnique({ where: { id } });
  if (!file) throw new HttpError(404, "File not found");
  await popupTask(u, file.taskId);
  // Only raster images may be embedded. Other content is always a download.
  const inline = preview && ["image/png", "image/jpeg"].includes(file.mime);
  return new Response(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
