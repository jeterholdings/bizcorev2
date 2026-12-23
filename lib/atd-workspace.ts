import type { User } from "@prisma/client";
import { ceoContext } from "./atd-ceo";
import { verifyCeoIdentity } from "./atd-ceo-contract";
import { operationalRequest } from "./atd-operational";
import { HttpError } from "./errors";
import {
  workspaceReadScopes,
  workspaceOperationScopes,
} from "./atd-workspace-catalog";
import { db } from "./db";
import { businessId, requireBusinessOwner } from "./business-context";
import { object, text } from "./finance-contract";
import { seal } from "./atd-connection";
import { hash, json } from "./operations-access";
const existingReads = {
  "ceo-financial-report": "tax.ceo.read",
  "ceo-audit": "tax.ceo.audit",
  "ceo-migration": "tax.ceo.migration",
  "ceo-migration-progress": "tax.ceo.migration",
  "ceo-inbox": "tax.ceo.messages.read",
  "ceo-messages": "tax.ceo.messages.read",
  "ceo-group-members": "tax.ceo.messages.read",
} as const;
const existingWrites = {
  "ceo.message.send": "tax.ceo.messages.write",
  "ceo.message.pin": "tax.ceo.messages.write",
  "ceo.message.read": "tax.ceo.messages.write",
  "ceo.appointment.create": "tax.ceo.appointments.write",
  "ceo.mappings.save": "tax.ceo.mappings.write",
  "team.invite": "tax.team.manage",
  "team.access": "tax.team.manage",
  "team.assign": "tax.team.manage",
} as const;
export const ceoWorkspaceReads = { ...workspaceReadScopes, ...existingReads };
export const ceoWorkspaceWrites = {
  ...workspaceOperationScopes,
  ...existingWrites,
};
export type WorkspaceResource = keyof typeof ceoWorkspaceReads;
export type WorkspaceOperation = keyof typeof ceoWorkspaceWrites;
export type JsonValue =
  null | boolean | string | number | JsonValue[] | { [key: string]: JsonValue };
function clean(
  value: unknown,
  depth = 0,
  budget = { remaining: 100000 },
): JsonValue {
  if (--budget.remaining < 0 || depth > 25)
    throw new HttpError(502, "ATD workspace response exceeds supported limits");
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "string" && value.length <= 50000) return value;
  if (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= Number.MAX_SAFE_INTEGER
  )
    return value;
  if (Array.isArray(value) && value.length <= 10000)
    return value.map((v) => clean(v, depth + 1, budget));
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length > 500)
      throw new HttpError(
        502,
        "ATD workspace response exceeds supported limits",
      );
    return Object.fromEntries(
      entries
        .filter(
          ([k]) =>
            !/^encrypted|^(?:passwordHash|tokenHash|sealedToken|accessToken|refreshToken|storageKey|thumbnailStorageKey|privateMetadata|__proto__|constructor|prototype)$/i.test(
              k,
            ),
        )
        .map(([k, v]) => [k, clean(v, depth + 1, budget)]),
    );
  }
  throw new HttpError(502, "ATD returned invalid workspace data");
}
function authorized(
  caps: Record<string, unknown>,
  scope: string,
  resource?: string,
  operation?: string,
) {
  if (!Array.isArray(caps.scopes) || !caps.scopes.includes(scope))
    throw new HttpError(
      403,
      `Your own CEO grant requires ${scope}. No access was expanded.`,
    );
  if (
    resource &&
    (!Array.isArray(caps.resources) || !caps.resources.includes(resource))
  )
    throw new HttpError(
      409,
      "The ATD release does not advertise this workspace resource",
    );
  if (
    operation &&
    (!Array.isArray(caps.operations) ||
      !caps.operations.some(
        (v) =>
          object(v).operation === operation && object(v).supported === true,
      ))
  )
    throw new HttpError(
      403,
      "ATD has not authorized this operation for your mapped CEO",
    );
}
export async function readCeoWorkspace(user: User, query: URLSearchParams) {
  const resource = query.get("resource") as WorkspaceResource;
  if (!Object.hasOwn(ceoWorkspaceReads, resource))
    throw new HttpError(400, "Choose a supported ATD workspace feature");
  const context = await ceoContext(user),
    { caps, expected, revision, connection } = context;
  authorized(caps, ceoWorkspaceReads[resource], resource);
  const params = Object.fromEntries(
    [...query.entries()].filter(([k]) =>
      [
        "view",
        "id",
        "q",
        "page",
        "status",
        "assignment",
        "before",
        "after",
        "batchId",
        "folder",
        "download",
        "clientId",
        "threadId",
        "replyToId",
      ].includes(k),
    ),
  );
  if (Object.values(params).some((v) => v.length > 2000))
    throw new HttpError(400, "ATD query is too long");
  const result = verifyCeoIdentity(
    await operationalRequest(user, resource, params, undefined, revision),
    expected,
  );
  if (
    typeof result.generatedAt !== "string" ||
    !Number.isFinite(Date.parse(result.generatedAt))
  )
    throw new HttpError(502, "ATD returned an invalid observation time");
  if (result.resource !== resource || result.schemaVersion !== 1)
    throw new HttpError(502, "ATD workspace identity or schema changed");
  let data: unknown;
  if (Object.hasOwn(workspaceReadScopes, resource)) data = result.data;
  else {
    const keys = {
      "ceo-financial-report": ["report"],
      "ceo-audit": ["audit"],
      "ceo-migration": [
        "rows",
        "page",
        "pageCount",
        "total",
        "batches",
        "activeClientId",
        "driveConnected",
      ],
      "ceo-migration-progress": ["progress"],
      "ceo-inbox": ["group"],
      "ceo-group-members": ["rows"],
      "ceo-messages": [
        "messages",
        "hasMore",
        "olderCursor",
        "latestCursor",
        "readState",
        "cursors",
        "pinned",
        "readThroughId",
        "unread",
      ],
    }[resource as keyof typeof existingReads];
    data = Object.fromEntries(
      keys.filter((k) => result[k] !== undefined).map((k) => [k, result[k]]),
    );
  }
  return {
    resource,
    data: clean(data),
    generatedAt: result.generatedAt,
    sourceOrigin: connection.origin,
    identity: { ...expected, connectionRevision: connection.revision },
    operations:
      resource !== "ceo-role-preview" && Array.isArray(caps.operations)
        ? caps.operations
            .filter(
              (v) =>
                Object.hasOwn(
                  ceoWorkspaceWrites,
                  object(v).operation as string,
                ) && object(v).supported === true,
            )
            .map((v) => String(object(v).operation))
        : [],
  };
}
export type CeoWorkspaceView = Awaited<ReturnType<typeof readCeoWorkspace>>;
function receiptState(receipt: Record<string, unknown>) {
  return receipt.state === "COMPLETED"
    ? "Confirmed"
    : receipt.state === "REJECTED"
      ? "Rejected"
      : "Needs review";
}
export async function ceoWorkspaceCommand(
  user: User,
  body: Record<string, unknown>,
) {
  const operation = text(body.operation, "Operation", 80) as WorkspaceOperation;
  if (!Object.hasOwn(ceoWorkspaceWrites, operation))
    throw new HttpError(400, "Unsupported CEO operation");
  const context = await ceoContext(user),
    { caps, connection, expected, revision } = context;
  authorized(caps, ceoWorkspaceWrites[operation], undefined, operation);
  const supplied = object(body.identity);
  if (
    supplied.tenantId !== expected.tenantId ||
    supplied.businessId !== expected.businessId ||
    supplied.actorMappingId !== expected.actorMappingId ||
    supplied.membershipId !== expected.membershipId ||
    supplied.connectionRevision !== connection.revision
  )
    throw new HttpError(
      409,
      "The source connection changed. Reload this feature before saving.",
    );
  const commandId = text(body.commandId, "Command ID", 36),
    targetId = text(body.targetId, "Source target", 100),
    input = object(body.input);
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      commandId,
    )
  )
    throw new HttpError(400, "Use one UUID per user intent");
  const intentHash = hash({
    operation,
    targetId,
    input,
    mapping: expected.actorMappingId,
  });
  const payloadHash = hash({ commandId, intentHash });
  const sealedInput = await seal(JSON.stringify(input), {
    ...connection,
    businessId: `${businessId()}:${user.id}:${expected.actorMappingId}:command:${commandId}`,
  });
  const claim = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${businessId()}), hashtext(${user.id + intentHash}))`;
    const prior = await tx.integrationCommand.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId: businessId(),
          idempotencyKey: commandId,
        },
      },
    });
    if (prior) {
      if (
        prior.actorId !== user.id ||
        prior.payloadHash !== payloadHash ||
        prior.tenantId !== expected.tenantId
      )
        throw new HttpError(409, "Command identity has different details");
      return { item: prior, execute: false };
    }
    const pending = await tx.integrationCommand.findFirst({
      where: {
        businessId: businessId(),
        actorId: user.id,
        tenantId: expected.tenantId,
        type: operation,
        targetId,
        status: { in: ["Sending", "Needs review"] },
        payload: { path: ["intentHash"], equals: intentHash },
      },
    });
    if (pending) return { item: pending, execute: false };
    const item = await tx.integrationCommand.create({
      data: {
        businessId: businessId(),
        tenantId: expected.tenantId,
        actorId: user.id,
        type: operation,
        targetId,
        idempotencyKey: commandId,
        payloadHash,
        payload: json({
          sealedInput,
          mapping: expected.actorMappingId,
          intentHash,
        }),
        status: "Sending",
        attempts: 1,
        leaseUntil: new Date(Date.now() + 330000),
      },
    });
    return { item, execute: true };
  });
  const item = claim.item;
  if (!claim.execute)
    return {
      id: item.id,
      status: item.status,
      commandId: item.idempotencyKey,
      error: item.error,
    };
  let status = "Needs review",
    error =
      "Source outcome is unconfirmed. Reconcile this command before creating another intent.",
    result: JsonValue = null,
    upload: { url: string; token: string } | undefined;
  try {
    const receipt = await operationalRequest(
      user,
      "command",
      {},
      { commandId, operation, targetId, input },
      revision,
    );
    status = receiptState(receipt);
    error =
      status === "Confirmed"
        ? ""
        : `ATD outcome: ${String(object(receipt.result ?? {}).code ?? receipt.state)}`;
    const raw = object(receipt.result ?? {});
    if (operation === "ceo.training.prepare" && status === "Confirmed") {
      const ticket = object(raw.uploadUrl),
        url = new URL(text(ticket.url, "Upload destination", 5000));
      if (url.protocol !== "https:")
        throw new HttpError(502, "ATD returned an invalid upload destination");
      upload = {
        url: url.href,
        token: text(ticket.token, "Upload ticket", 10000),
      };
    }
    result = clean(
      Object.fromEntries(
        [
          "code",
          "appointmentId",
          "messageId",
          "invitationId",
          "threadId",
          "requestId",
          "batchId",
          "intakeId",
          "clientMembershipId",
          "delivery",
          "version",
        ]
          .filter((k) => raw[k] !== undefined)
          .map((k) => [k, raw[k]]),
      ),
    );
  } catch (e) {
    if (e instanceof HttpError) {
      error = e.message;
      if ([400, 401, 403, 404, 413, 415, 422, 429].includes(e.status))
        status = "Rejected";
    }
  }
  await db.$transaction(async (tx) => {
    await tx.integrationCommand.update({
      where: { id: item.id },
      data: { status, error, leaseUntil: null, resultReference: commandId },
    });
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: user.id,
        entityId: item.id,
        center: "Executive",
        action: "ATD CEO operation recorded",
        details: `${operation} · ${status}`,
      },
    });
  });
  return {
    id: item.id,
    status,
    error,
    commandId,
    result,
    ...(upload ? { upload } : {}),
  };
}
export async function reconcileCeoWorkspaceCommand(
  user: User,
  body: Record<string, unknown>,
) {
  const { expected, revision } = await ceoContext(user);
  const item = await db.integrationCommand.findFirst({
    where: {
      id: text(body.id, "Receipt", 100),
      businessId: businessId(),
      actorId: user.id,
      tenantId: expected.tenantId,
    },
  });
  if (!item || object(item.payload).mapping !== expected.actorMappingId)
    throw new HttpError(
      404,
      "This receipt is not available for your current source identity",
    );
  const receipt = await operationalRequest(
      user,
      "command",
      { commandId: item.idempotencyKey },
      undefined,
      revision,
    ),
    status = receiptState(receipt);
  await db.integrationCommand.update({
    where: { id: item.id },
    data: {
      status,
      error:
        status === "Confirmed" ? "" : `ATD outcome: ${String(receipt.state)}`,
      resultReference: item.idempotencyKey,
      leaseUntil: null,
    },
  });
  return { id: item.id, status, commandId: item.idempotencyKey };
}

export async function ceoWorkspaceReceipts(user: User) {
  requireBusinessOwner(user);
  return {
    rows: await db.integrationCommand.findMany({
      where: {
        businessId: businessId(),
        actorId: user.id,
        payload: { path: ["sealedInput"], not: "" },
      },
      select: {
        id: true,
        type: true,
        status: true,
        error: true,
        createdAt: true,
        resultReference: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  };
}

export async function ceoMigrationFile(user: User, query: URLSearchParams) {
  const { caps, expected, revision } = await ceoContext(user);
  authorized(caps, "tax.ceo.migration.details.read", "ceo-migration-documents");
  const params = Object.fromEntries(
    ["id", "folder", "fileId"].map((key) => [
      key,
      text(query.get(key), key, key === "folder" ? 500 : 100),
    ]),
  );
  return (await import("./atd-operational")).operationalFileRequest(
    user,
    params,
    {
      ...expected,
      ...revision,
      membershipId: expected.membershipId,
      businessId: expected.businessId,
      actorMappingId: expected.actorMappingId,
    },
  );
}
