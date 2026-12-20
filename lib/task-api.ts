import { randomBytes, createHash } from "node:crypto";
import type { User } from "@prisma/client";
import { db } from "./db";
import { businessId, withBusiness } from "./business-context";
import { sessionHash } from "./password";
import { HttpError } from "./errors";
import { portalContext } from "./team-portal";
export async function taskApiKeysMutation(u: User, b: Record<string, unknown>) {
  if ((await portalContext(u)).portalOnly)
    throw new HttpError(403, "Task API keys require a workspace account");
  if (b.revoke) {
    const result = await db.taskApiKey.updateMany({
      where: {
        id: String(b.id),
        userId: u.id,
        businessId: businessId(),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (!result.count)
      throw new HttpError(404, "Active task API key not found");
    return { revoked: true };
  }
  if (typeof b.label !== "string" || !b.label.trim() || b.label.length > 100)
    throw new HttpError(400, "Name this task integration");
  if (
    (await db.taskApiKey.count({
      where: {
        businessId: businessId(),
        userId: u.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    })) >= 5
  )
    throw new HttpError(409, "Revoke an existing key before adding another");
  const token = `bizcore_tasks_${randomBytes(32).toString("base64url")}`;
  const key = await db.taskApiKey.create({
    data: {
      businessId: businessId(),
      userId: u.id,
      label: b.label.trim(),
      tokenHash: sessionHash(token),
      expiresAt: new Date(Date.now() + 90 * 86400000),
    },
  });
  return { id: key.id, token, expiresAt: key.expiresAt };
}
export async function receiveAiTask(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new HttpError(415, "JSON content type required");
  const token =
    request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  if (!token.startsWith("bizcore_tasks_") || token.length > 200)
    throw new HttpError(401, "Invalid task API credential");
  const key = await db.taskApiKey.findUnique({
    where: { tokenHash: sessionHash(token) },
    include: { user: true },
  });
  if (!key || key.revokedAt || key.expiresAt <= new Date() || !key.user.active)
    throw new HttpError(401, "Task API credential is expired or revoked");
  const raw = await request.text();
  if (raw.length > 20000) throw new HttpError(413, "Task request too large");
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new HttpError(400, "Provide a task object");
  const requestId = body.requestId;
  if (
    typeof requestId !== "string" ||
    !/^[a-zA-Z0-9._-]{1,100}$/.test(requestId)
  )
    throw new HttpError(400, "Provide a stable requestId for this task");
  if (body.businessId && body.businessId !== key.businessId)
    throw new HttpError(403, "This key is restricted to its own business");
  return withBusiness(key.user, key.businessId, async (actor) => {
    if ((await portalContext(actor)).portalOnly)
      throw new HttpError(403, "Workspace task access was removed");
    const input = {
      title: body.title,
      description: body.description ?? "",
      center: body.center ?? actor.center,
      businessId: key.businessId,
      assigneeId: body.assigneeId ?? key.userId,
      ...(body.assigneeIds === undefined
        ? {}
        : { assigneeIds: body.assigneeIds }),
      priority: body.priority ?? "Normal",
      dueDate: body.dueDate ?? null,
      estimatedHours: body.estimatedHours ?? 0,
      status: "To do",
    };
    const hash = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");

    const { mutate } = await import("./service");
    const task = (await mutate(actor, "tasks", input, {
      reference: `ai:${key.id}:${requestId}`,
      hash,
    })) as { id: string; title: string; status: string };
    await db.taskApiKey.update({
      where: { id: key.id },
      data: { lastUsedAt: new Date() },
    });
    return { id: task.id, title: task.title, status: task.status };
  });
}
export function taskActionSchema(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "BizCore task creation",
      version: "1.0.0",
      description:
        "Create tasks from user-approved notes, meetings, or email summaries. The key restricts actions to its owner's business and permissions.",
    },
    servers: [{ url: origin }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } },
    },
    paths: {
      "/api/integrations/ai-tasks": {
        post: {
          operationId: "createBizCoreTask",
          "x-openai-isConsequential": true,
          summary: "Create a BizCore task",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["requestId", "title"],
                  properties: {
                    requestId: {
                      type: "string",
                      description:
                        "Unique stable ID for this task; reuse it only for retries of identical input",
                    },
                    title: { type: "string", maxLength: 200 },
                    description: { type: "string" },
                    center: { type: "string" },
                    assigneeId: { type: "string" },
                    assigneeIds: { type: "array", items: { type: "string" } },
                    priority: {
                      type: "string",
                      enum: ["Low", "Normal", "High", "Critical"],
                    },
                    dueDate: { type: "string", format: "date" },
                    estimatedHours: { type: "number", minimum: 0 },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description:
                "Created task or original result for an identical retry",
            },
            "401": { description: "Expired or revoked credential" },
            "403": { description: "Owner lacks permission" },
            "409": { description: "Request ID reused with different input" },
          },
        },
      },
    },
  };
}
