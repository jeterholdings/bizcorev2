import { canAction } from "./config";
import { assertCaseBusiness, businessId } from "./business-context";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { HttpError } from "./errors";
import { mayCase, type Step } from "./revisions";
import type { User } from "@prisma/client";
const root = path.join(process.cwd(), ".local", "uploads");
const MAX = 3 * 1024 * 1024;
export async function uploadEvidence(req: Request, u: User) {
  if (!canAction(u, "Operations", "edit"))
    throw new HttpError(
      403,
      "Your Operations permissions do not allow evidence uploads",
    );
  if (!req.headers.get("content-type")?.includes("multipart/form-data"))
    throw new HttpError(415, "Multipart form required");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "File required");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX + 65536) {
      await reader.cancel();
      throw new HttpError(413, "Maximum evidence size is 3 MB");
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const form = await new Response(bytes, {
    headers: { "Content-Type": req.headers.get("content-type")! },
  }).formData();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX)
    throw new HttpError(400, "Choose a nonempty file up to 3 MB");
  const c = await db.serviceCase.findUnique({
    where: { id: String(form.get("caseId")) },
  });
  if (!c) throw new HttpError(404, "Service case not found");
  await assertCaseBusiness(c.id);
  if (!mayCase(u, c)) throw new HttpError(403, "Access denied");
  if (c.status !== "Open")
    throw new HttpError(409, "Completed cases are locked");
  const stepId = String(form.get("stepId"));
  if (!(c.steps as Step[]).some((s) => s.id === stepId))
    throw new HttpError(400, "Workflow step not found");
  const ext = path.extname(file.name).toLowerCase();
  const mime: Record<string, string> = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".txt": "text/plain",
    ".csv": "text/csv",
    ".docx":
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  if (!mime[ext])
    throw new HttpError(400, "Use PDF, PNG, JPG, TXT, CSV, or DOCX");
  const id = randomUUID(),
    name = path
      .basename(file.name)
      .replace(/[\r\n\x00-\x1F]/g, "")
      .slice(0, 180);
  return await db.$transaction(async (tx) => {
    const attachment = await tx.attachment.create({
      data: {
        id,
        caseId: c.id,
        stepId,
        name,
        mime: mime[ext],
        size: file.size,
        uploadedBy: u.id,
      },
    });
    await tx.evidenceContent.create({
      data: { attachmentId: id, bytes: Buffer.from(await file.arrayBuffer()) },
    });
    await tx.audit.create({
      data: {
        actorId: u.id,
        businessId: businessId(),
        action: "Evidence uploaded",
        entityId: c.id,
        center: "Operations",
        details: `${c.title} · ${name}`,
      },
    });
    return attachment;
  });
}
export async function downloadEvidence(id: string, u: User) {
  const a = await db.attachment.findUnique({
    where: { id },
    include: { case: true },
  });
  if (!a) throw new HttpError(404, "File not found");
  await assertCaseBusiness(a.case.id);
  if (!mayCase(u, a.case)) throw new HttpError(403, "Access denied");
  let bytes;
  try {
    const content = await db.evidenceContent.findUnique({
      where: { attachmentId: a.id },
    });
    bytes = content
      ? Buffer.from(content.bytes)
      : await readFile(path.join(root, a.id));
  } catch {
    throw new HttpError(404, "Stored evidence is unavailable");
  }
  return new Response(bytes, {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
