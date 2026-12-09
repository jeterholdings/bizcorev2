import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { User, Prisma, AtdConnection } from "@prisma/client";
import { db } from "./db";
import {
  currentBusiness,
  businessId,
  requireBusinessOwner,
  withBusiness,
} from "./business-context";
import { HttpError } from "./errors";
import type { AtdSnapshot, AtdPerson, AtdView } from "./atd-types";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unavailable = (message: string): never => {
  throw new HttpError(502, message);
};
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v))
    return unavailable("ATD returned an invalid operations response");
  return v as Record<string, unknown>;
}
function str(v: unknown, max = 200) {
  if (typeof v !== "string" || v.length > max)
    return unavailable("ATD returned invalid text fields");
  return v;
}
function count(v: unknown) {
  if (!Number.isSafeInteger(v) || Number(v) < 0 || Number(v) > 1e10)
    return unavailable("ATD returned invalid aggregate counts");
  return Number(v);
}
function timestamp(v: unknown) {
  const s = str(v, 80),
    d = new Date(s);
  if (!s || isNaN(+d)) return unavailable("ATD returned invalid timestamps");
  return d.toISOString();
}
function rows(v: unknown, max = 1000) {
  if (!Array.isArray(v) || v.length > max)
    return unavailable("ATD returned an unsupported detail list");
  return v as unknown[];
}
function people(v: unknown, steps = false): AtdPerson[] {
  return rows(v).map((raw) => {
    const r = obj(raw);
    return {
      id: str(r.id, 160),
      name: str(r.name),
      status: str(r.status, 80),
      createdAt: timestamp(r.createdAt),
      updatedAt: timestamp(r.updatedAt),
      ...(steps
        ? {
            steps: rows(r.steps, 40).map((raw) => {
              const s = obj(raw);
              if (typeof s.complete !== "boolean")
                return unavailable("ATD returned invalid completion flags");
              return { label: str(s.label, 160), complete: s.complete };
            }),
          }
        : {}),
    };
  });
}
export function validateAtdSnapshot(
  payload: unknown,
  tenantId: string,
  remoteBusinessId: string,
): AtdSnapshot {
  const root = obj(payload);
  if (root.tenantId !== tenantId || root.businessId !== remoteBusinessId)
    throw new HttpError(
      502,
      "ATD scope does not match this connection. No data was imported.",
    );
  const ops = obj(root.operations);
  if (ops.version !== 1)
    throw new HttpError(
      502,
      "The deployed ATD bridge needs the supported operations summary release",
    );
  const totals = obj(ops.totals),
    metrics = obj(ops.clientMetrics);
  return {
    version: 1,
    totals: {
      clients: count(totals.clients),
      onboarding: count(totals.onboarding),
      onboardingComplete: count(totals.onboardingComplete),
      applications: count(totals.applications),
    },
    clientMetrics: {
      inProgress: count(metrics.inProgress),
      registeredClients: count(metrics.registeredClients),
    },
    clients: people(ops.clients),
    onboarding: people(ops.onboarding, true),
    applications: people(ops.applications, true),
    returnActivity: rows(root.clients).map((raw) => {
      const r = obj(raw);
      return {
        id: str(r.id, 160),
        name: [str(r.firstName ?? "", 100), str(r.lastName ?? "", 100)]
          .filter(Boolean)
          .join(" "),
        status: str(r.status, 80),
        updatedAt: timestamp(r.updatedAt),
        returns: rows(r.returnProfiles, 200).map((raw) => {
          const p = obj(raw);
          const year = count(p.taxYear);
          if (year < 1900 || year > 2200)
            return unavailable("ATD returned an invalid tax year");
          return {
            id: str(p.id, 160),
            taxYear: year,
            status: str(p.status, 80),
            updatedAt: timestamp(p.updatedAt),
          };
        }),
      };
    }),
  };
}
function origin() {
  const value = process.env.TAXCORE_ORIGIN ?? "https://www.americastaxdr.com";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(503, "ATD origin is not configured correctly");
  }
  if (
    url.origin !== value ||
    url.username ||
    url.password ||
    !(
      url.origin === "https://www.americastaxdr.com" ||
      (process.env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        url.hostname === "127.0.0.1")
    )
  )
    throw new HttpError(503, "ATD origin must be the approved ATD site");
  return url.origin;
}
function pins(tenantId?: string, remoteBusinessId?: string) {
  if (
    process.env.ATD_BUSINESS_ID &&
    businessId() !== process.env.ATD_BUSINESS_ID
  )
    throw new HttpError(
      403,
      "ATD is configured for a different BizCore business",
    );
  if (
    tenantId &&
    process.env.ATD_TENANT_ID &&
    tenantId !== process.env.ATD_TENANT_ID
  )
    throw new HttpError(403, "ATD tenant does not match the configured tenant");
  if (
    remoteBusinessId &&
    process.env.ATD_REMOTE_BUSINESS_ID &&
    remoteBusinessId !== process.env.ATD_REMOTE_BUSINESS_ID
  )
    throw new HttpError(
      403,
      "ATD grant business does not match the configured source business",
    );
}
async function key() {
  if (process.env.ATD_ENCRYPTION_KEY) {
    const value = Buffer.from(process.env.ATD_ENCRYPTION_KEY, "base64");
    if (value.length !== 32)
      throw new HttpError(
        503,
        "ATD encryption key must be 32 bytes encoded as base64",
      );
    return value;
  }
  if (process.env.NODE_ENV === "production")
    throw new HttpError(
      503,
      "Configure ATD_ENCRYPTION_KEY before connecting ATD",
    );
  const dir = path.join(process.cwd(), ".local");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "atd-connection.key");
  try {
    await writeFile(file, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const value = await readFile(file);
  if (value.length !== 32)
    throw new HttpError(503, "The local ATD encryption key is invalid");
  return value;
}
function aad(c: {
  businessId: string;
  tenantId: string;
  remoteBusinessId: string;
  origin: string;
}) {
  return Buffer.from(
    JSON.stringify([c.businessId, c.tenantId, c.remoteBusinessId, c.origin]),
  );
}
async function seal(token: string, c: Parameters<typeof aad>[0]) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", await key(), iv);
  cipher.setAAD(aad(c));
  const encrypted = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((x) => x.toString("base64url"))
    .join(".");
}
async function unseal(c: AtdConnection) {
  try {
    const [iv, tag, data] = c.sealedToken
      .split(".")
      .map((x) => Buffer.from(x, "base64url"));
    const cipher = createDecipheriv("aes-256-gcm", await key(), iv);
    cipher.setAAD(aad(c));
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(data), cipher.final()]).toString(
      "utf8",
    );
  } catch {
    throw new HttpError(
      503,
      "The stored ATD grant cannot be decrypted. Restore its encryption key or reconnect.",
    );
  }
}
async function jsonLimited(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return unavailable("ATD returned an empty response");
  let total = 0;
  const parts: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 12 * 1024 * 1024) {
      await reader.cancel();
      return unavailable("ATD response exceeds the supported snapshot size");
    }
    parts.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    return unavailable("ATD returned an unreadable response");
  }
}
async function fetchSnapshot(
  c: {
    businessId: string;
    tenantId: string;
    remoteBusinessId: string;
    origin: string;
  },
  token: string,
  etag = "",
) {
  let response: Response;
  try {
    response = await fetch(
      `${c.origin}/api/integrations/bizcore?conditional=1`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-BizCore-Business": c.remoteBusinessId,
          ...(etag ? { "If-None-Match": etag } : {}),
        },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      },
    );
  } catch {
    throw new HttpError(
      502,
      "ATD could not be reached. The last successful snapshot has not been refreshed.",
    );
  }
  if (response.status === 401 || response.status === 403)
    throw new HttpError(
      response.status,
      "ATD denied access. Its grant may be expired, revoked, or scoped differently.",
    );
  if (response.status === 304) return { data: null, etag };
  if (!response.ok)
    throw new HttpError(
      502,
      response.status === 404
        ? "The deployed ATD integration endpoint is unavailable."
        : "ATD could not supply its operations summary.",
    );
  const tag = response.headers.get("etag") ?? "";
  if (tag.length > 512)
    throw new HttpError(502, "ATD returned invalid cache metadata");
  return {
    data: validateAtdSnapshot(
      await jsonLimited(response),
      c.tenantId,
      c.remoteBusinessId,
    ),
    etag: tag,
  };
}
export async function atdStatus(u: User): Promise<AtdView> {
  requireBusinessOwner(u);
  const c = await db.atdConnection.findUnique({
    where: { businessId: businessId() },
  });
  let configurationError = "";
  try {
    pins(c?.tenantId, c?.remoteBusinessId);
    if (c && c.origin !== origin())
      configurationError = "ATD origin changed; reconnect before loading data.";
  } catch (e) {
    configurationError = (e as Error).message;
  }
  return {
    businessId: businessId(),
    businessName: currentBusiness().name,
    configuration: {
      origin: origin(),
      localBusinessId: process.env.ATD_BUSINESS_ID ?? businessId(),
      expectedTenantId: process.env.ATD_TENANT_ID ?? "",
      expectedRemoteBusinessId: process.env.ATD_REMOTE_BUSINESS_ID ?? "",
      allowed: !configurationError,
    },
    connection: c
      ? {
          tenantId: c.tenantId,
          remoteBusinessId: c.remoteBusinessId,
          origin: c.origin,
          state: configurationError ? "Configuration changed" : c.state,
          lastCheckedAt: c.lastCheckedAt?.toISOString() ?? null,
          lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
          lastError: configurationError || c.lastError,
        }
      : null,
    data:
      c && !configurationError && c.data
        ? (c.data as unknown as AtdSnapshot)
        : null,
  };
}
async function audit(u: User, action: string) {
  await db.audit.create({
    data: {
      businessId: businessId(),
      actorId: u.id,
      action,
      entityId: businessId(),
      center: "Executive",
      details: "ATD operations connection",
    },
  });
}
export async function atdConnect(u: User, b: Record<string, unknown>) {
  requireBusinessOwner(u);
  const tenantId = typeof b.tenantId === "string" ? b.tenantId.trim() : "",
    remoteBusinessId =
      typeof b.remoteBusinessId === "string" ? b.remoteBusinessId.trim() : "",
    token = typeof b.token === "string" ? b.token.trim() : "";
  if (
    !tenantId ||
    tenantId.length > 160 ||
    !UUID.test(remoteBusinessId) ||
    !TOKEN.test(token)
  )
    throw new HttpError(
      400,
      "Enter the ATD tenant ID, the grant’s business UUID, and its scoped 43-character token",
    );
  pins(tenantId, remoteBusinessId);
  const mapping = {
    businessId: businessId(),
    tenantId,
    remoteBusinessId,
    origin: origin(),
  };
  const duplicate = await db.atdConnection.findFirst({
    where: {
      businessId: { not: businessId() },
      OR: [{ remoteBusinessId }, { origin: mapping.origin, tenantId }],
    },
    select: { businessId: true },
  });
  if (duplicate)
    throw new HttpError(
      409,
      "This ATD workspace is already linked to a different BizCore business",
    );
  const result = await fetchSnapshot(mapping, token);
  if (!result.data)
    throw new HttpError(502, "ATD did not provide an initial snapshot");
  const data = {
    ...mapping,
    sealedToken: await seal(token, mapping),
    data: result.data as unknown as Prisma.InputJsonValue,
    etag: result.etag,
    state: "Connected",
    lastCheckedAt: new Date(),
    lastSyncedAt: new Date(),
    lastError: "",
    syncStartedAt: null,
  };
  await db.atdConnection.upsert({
    where: { businessId: businessId() },
    create: data,
    update: { ...data, revision: { increment: 1 } },
  });
  await audit(u, "ATD connection verified");
  return atdStatus(u);
}
export async function atdRefresh(u: User) {
  requireBusinessOwner(u);
  const c = await db.atdConnection.findUnique({
    where: { businessId: businessId() },
  });
  if (!c) throw new HttpError(409, "Connect ATD before refreshing");
  pins(c.tenantId, c.remoteBusinessId);
  if (c.origin !== origin())
    throw new HttpError(409, "ATD origin changed. Reconnect before refreshing");
  if (c.lastCheckedAt && Date.now() - c.lastCheckedAt.getTime() < 15000)
    return atdStatus(u);
  const started = new Date();
  const lock = await db.atdConnection.updateMany({
    where: {
      businessId: c.businessId,
      revision: c.revision,
      OR: [
        { syncStartedAt: null },
        { syncStartedAt: { lt: new Date(Date.now() - 30000) } },
      ],
    },
    data: { syncStartedAt: started },
  });
  if (!lock.count) throw new HttpError(409, "ATD refresh is already running");
  try {
    const result = await fetchSnapshot(
      c,
      await unseal(c),
      c.data ? c.etag : "",
    );
    if (!result.data && !c.data)
      throw new HttpError(502, "ATD returned no initial operations data");
    const changed = await db.atdConnection.updateMany({
      where: {
        businessId: c.businessId,
        revision: c.revision,
        syncStartedAt: started,
      },
      data: {
        ...(result.data
          ? { data: result.data as unknown as Prisma.InputJsonValue }
          : {}),
        etag: result.etag,
        state: "Connected",
        lastCheckedAt: new Date(),
        lastSyncedAt: new Date(),
        lastError: "",
        syncStartedAt: null,
      },
    });
    if (!changed.count)
      throw new HttpError(409, "The ATD connection changed during refresh");
    return atdStatus(u);
  } catch (e) {
    const error =
      e instanceof HttpError ? e : new HttpError(502, "ATD refresh failed");
    await db.atdConnection.updateMany({
      where: {
        businessId: c.businessId,
        revision: c.revision,
        syncStartedAt: started,
      },
      data: {
        state: [401, 403].includes(error.status)
          ? "Access denied"
          : "Refresh failed",
        lastCheckedAt: new Date(),
        lastError: error.message,
        syncStartedAt: null,
        ...([401, 403].includes(error.status)
          ? { data: (await import("@prisma/client")).Prisma.DbNull, etag: "" }
          : {}),
      },
    });
    throw error;
  }
}
export async function atdDisconnect(u: User) {
  requireBusinessOwner(u);
  await db.atdConnection.deleteMany({ where: { businessId: businessId() } });
  await audit(u, "ATD connection disconnected");
  return atdStatus(u);
}
export async function atdJob(request: Request) {
  const secret = process.env.ATD_SYNC_JOB_SECRET,
    supplied =
      request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || secret.length < 32)
    throw new HttpError(503, "ATD scheduled sync is not configured");
  const a = Buffer.from(secret),
    b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new HttpError(401, "Invalid job credentials");
  const body = await request.json();
  if (typeof body.businessId !== "string")
    throw new HttpError(400, "A business workspace ID is required");
  const business = await db.business.findUnique({
    where: { id: body.businessId },
    include: { owner: true },
  });
  if (!business?.owner?.active)
    throw new HttpError(403, "The business owner is unavailable");
  return withBusiness(business.owner, business.id, async (actor) => {
    const status = await atdRefresh(actor);
    return {
      businessId: business.id,
      state: status.connection?.state,
      lastCheckedAt: status.connection?.lastCheckedAt,
    };
  });
}
