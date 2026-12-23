import { randomUUID } from "node:crypto";
import type { User, AtdConnection } from "@prisma/client";
import { db } from "./db";
import {
  businessId,
  businessMember,
  requireBusinessOwner,
} from "./business-context";
import { HttpError } from "./errors";
import { origin, pins, seal, unseal, jsonLimited } from "./atd-connection";
import { object, text } from "./finance-contract";

async function exchange(
  c: Pick<AtdConnection, "origin" | "remoteBusinessId">,
  token: string,
  resource: string,
  query: Record<string, string> = {},
  body?: unknown,
) {
  const url = new URL("/api/integrations/bizcore/v2", c.origin);
  url.searchParams.set("resource", resource);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let response: Response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(body ? 280000 : 30000),
      headers: {
        Authorization: `Bearer ${token}`,
        "x-bizcore-business": c.remoteBusinessId,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new HttpError(
      502,
      "ATD outcome is unconfirmed. Inspect source state before submitting another command.",
    );
  }
  const result = object(await jsonLimited(response));
  // Receipts are retained even when the domain rejected a command or its outcome is unknown.
  if (!response.ok && !(body && typeof result.commandId === "string"))
    throw new HttpError(
      [400, 401, 403, 404, 409, 422, 429].includes(response.status)
        ? response.status
        : 502,
      response.status === 403 && result.code === "FORBIDDEN"
        ? `ATD denied ${resource}. Your own mapped grant and ATD role must authorize this resource; a connected CEO dashboard alone does not provide operational access.`
        : "ATD did not authorize or complete this request. Refresh source access and state.",
    );
  return result;
}
export async function operationalConnect(
  owner: User,
  input: Record<string, unknown>,
  options: { preserveLegacy?: boolean; requireCeo?: boolean } = {},
) {
  requireBusinessOwner(owner);
  const user = await businessMember(text(input.userId, "BizCore member"));
  const tenantId = text(input.tenantId, "ATD tenant", 160),
    remoteBusinessId = text(input.remoteBusinessId, "ATD grant business", 100),
    token = text(input.token, "Scoped token", 100);
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    !/^[0-9a-f-]{36}$/i.test(remoteBusinessId)
  )
    throw new HttpError(
      400,
      "Supply the exact ATD scoped token and business UUID",
    );
  pins(tenantId, remoteBusinessId);
  const mapping = {
    businessId: businessId(),
    tenantId,
    remoteBusinessId,
    origin: origin(),
  };
  const result = await exchange(mapping, token, "capabilities");
  const actor = object(result.actor);
  if (
    result.protocolVersion !== 2 ||
    result.tenantId !== tenantId ||
    result.businessId !== remoteBusinessId ||
    typeof result.actorMappingId !== "string" ||
    !Array.isArray(result.scopes) ||
    result.scopes.some((v) => typeof v !== "string")
  )
    throw new HttpError(502, "ATD operational identity could not be verified");
  if (
    options.requireCeo &&
    (user.id !== owner.id ||
      actor.role !== "CEO" ||
      !(result.scopes as string[]).includes("tax.ceo.read"))
  )
    throw new HttpError(
      403,
      "Use your own ATD CEO grant with tax.ceo.read access",
    );
  const previous = await db.atdConnection.findUnique({
    where: { businessId: businessId() },
  });
  if (
    previous &&
    (previous.tenantId !== tenantId ||
      previous.remoteBusinessId !== remoteBusinessId ||
      previous.origin !== mapping.origin)
  )
    throw new HttpError(
      409,
      "Reconnect the intended source workspace before mapping actors",
    );
  const sealedToken = await seal(token, {
    ...mapping,
    businessId: `${mapping.businessId}:${user.id}:${result.actorMappingId}`,
  });
  await db.$transaction(async (tx) => {
    const c =
      previous ??
      (await tx.atdConnection.create({
        data: {
          ...mapping,
          protocolVersion: 2,
          sealedToken: "",
          state: "Connected",
          lastCheckedAt: new Date(),
          lastSyncedAt: new Date(),
        },
      }));
    if (!(options.preserveLegacy && previous?.protocolVersion === 1))
      await tx.atdConnection.update({
        where: { businessId: businessId() },
        data: { protocolVersion: 2 },
      });
    const data = {
      connectionRevision: c.revision,
      actorMappingId: String(result.actorMappingId),
      sourceMembershipId: text(actor.membershipId, "Source member", 100),
      sealedToken,
      scopes: result.scopes as string[],
      verifiedAt: new Date(),
    };
    await tx.atdActorGrant.upsert({
      where: {
        businessId_userId: { businessId: businessId(), userId: user.id },
      },
      create: { businessId: businessId(), userId: user.id, ...data },
      update: { ...data, revision: { increment: 1 } },
    });
    await tx.audit.create({
      data: {
        businessId: businessId(),
        actorId: owner.id,
        action: "ATD actor mapping verified",
        entityId: user.id,
        center: "Executive",
        details: `Source member ${data.sourceMembershipId}`,
      },
    });
  });
  return { ok: true };
}
export async function operationalRequest(
  user: User,
  resource: string,
  query: Record<string, string> = {},
  command?: {
    commandId?: string;
    operation: string;
    targetId: string;
    expectedRevision?: number;
    input: unknown;
  },
  expected?: { tenantId: string; revision: number; actorMappingId?: string },
) {
  await businessMember(user.id);
  const c = await db.atdConnection.findUnique({
      where: { businessId: businessId() },
    }),
    grant = await db.atdActorGrant.findUnique({
      where: {
        businessId_userId: { businessId: businessId(), userId: user.id },
      },
    });
  if (
    !c ||
    !grant ||
    c.state === "Access denied" ||
    grant.connectionRevision !== c.revision
  )
    throw new HttpError(
      403,
      "An owner must verify your own ATD actor connection in Integration Controls",
    );
  pins(c.tenantId, c.remoteBusinessId);
  if (
    c.origin !== origin() ||
    (expected &&
      (c.revision !== expected.revision ||
        c.tenantId !== expected.tenantId ||
        (expected.actorMappingId &&
          grant.actorMappingId !== expected.actorMappingId)))
  )
    throw new HttpError(409, "Source connection changed; no request was sent");
  const token = await unseal({
    ...c,
    businessId: `${c.businessId}:${user.id}:${grant.actorMappingId}`,
    sealedToken: grant.sealedToken,
  });
  const result = await exchange(
    c,
    token,
    resource,
    query,
    command
      ? {
          protocolVersion: 2,
          commandId: command.commandId ?? randomUUID(),
          businessId: c.remoteBusinessId,
          tenantId: c.tenantId,
          actorMappingId: grant.actorMappingId,
          operation: command.operation,
          targetId: command.targetId,
          ...(command.expectedRevision !== undefined
            ? { expectedRevision: command.expectedRevision }
            : {}),
          input: command.input,
        }
      : undefined,
  );
  const [current, currentGrant] = await Promise.all([
    db.atdConnection.findUnique({ where: { businessId: businessId() } }),
    db.atdActorGrant.findUnique({ where: { id: grant.id } }),
  ]);
  if (
    current?.revision !== c.revision ||
    currentGrant?.revision !== grant.revision
  )
    throw new HttpError(
      409,
      "Connection changed during source request; reconcile the result",
    );
  return result;
}

/** Streams a protected preview without exposing the actor token to the browser. */
export async function operationalFileRequest(
  user: User,
  query: Record<string, string>,
  expected: {
    tenantId: string;
    revision: number;
    actorMappingId: string;
    membershipId: string;
    businessId: string;
  },
) {
  await businessMember(user.id);
  const [c, grant] = await Promise.all([
    db.atdConnection.findUnique({ where: { businessId: businessId() } }),
    db.atdActorGrant.findUnique({
      where: {
        businessId_userId: { businessId: businessId(), userId: user.id },
      },
    }),
  ]);
  if (
    !c ||
    !grant ||
    c.state === "Access denied" ||
    grant.connectionRevision !== c.revision
  )
    throw new HttpError(403, "Verify your own ATD actor connection");
  pins(c.tenantId, c.remoteBusinessId);
  if (
    c.origin !== origin() ||
    c.revision !== expected.revision ||
    c.tenantId !== expected.tenantId ||
    grant.actorMappingId !== expected.actorMappingId ||
    grant.sourceMembershipId !== expected.membershipId
  )
    throw new HttpError(
      409,
      "Source connection changed; refresh before opening documents",
    );
  const token = await unseal({
    ...c,
    businessId: `${c.businessId}:${user.id}:${grant.actorMappingId}`,
    sealedToken: grant.sealedToken,
  });
  const url = new URL("/api/integrations/bizcore/v2", c.origin);
  url.searchParams.set("resource", "ceo-migration-documents");
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-bizcore-business": c.remoteBusinessId,
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(
      response.status,
      "ATD could not authorize or load this document",
    );
  }
  const mime = response.headers.get("Content-Type")?.split(";")[0] ?? "";
  const headerIdentity = {
    "X-ATD-Tenant": expected.tenantId,
    "X-ATD-Business": expected.businessId,
    "X-ATD-Actor-Mapping": expected.actorMappingId,
    "X-ATD-Membership": expected.membershipId,
  };
  const [current, currentGrant] = await Promise.all([
    db.atdConnection.findUnique({ where: { businessId: businessId() } }),
    db.atdActorGrant.findUnique({ where: { id: grant.id } }),
  ]);
  if (
    !["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(
      mime,
    ) ||
    Object.entries(headerIdentity).some(
      ([k, v]) => response.headers.get(k) !== v,
    ) ||
    current?.revision !== c.revision ||
    currentGrant?.revision !== grant.revision
  ) {
    await response.body?.cancel();
    throw new HttpError(409, "Document identity or connection changed");
  }
  let size = 0;
  const body = response.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > 25 * 1024 * 1024) {
          controller.error(Error("Document exceeds the preview size limit"));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  if (!body) throw new HttpError(502, "ATD returned an empty document");
  return new Response(body, {
    headers: {
      "Content-Type": mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
      "Content-Disposition": "inline",
    },
  });
}
