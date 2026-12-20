import sanitizeHtml from "sanitize-html";
import { randomBytes } from "node:crypto";
import type { User, ZohoMailConnection } from "@prisma/client";
import { db } from "./db";
import { businessId, withBusiness } from "./business-context";
import { sessionHash } from "./password";
import { seal, unseal } from "./atd-connection";
import { HttpError } from "./errors";
export function sanitizeZohoContent(content: string) {
  return sanitizeHtml(content.slice(0, 500000), {
    allowedTags: sanitizeHtml.defaults.allowedTags.filter(
      (tag) =>
        ![
          "img",
          "iframe",
          "object",
          "embed",
          "svg",
          "math",
          "video",
          "audio",
          "source",
          "form",
          "input",
          "button",
          "meta",
          "link",
          "style",
          "script",
        ].includes(tag),
    ),
    allowedAttributes: {
      "*": ["title"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
    },
    allowProtocolRelative: false,
    nonTextTags: [
      "style",
      "script",
      "textarea",
      "option",
      "noscript",
      "iframe",
      "object",
      "embed",
    ],
  });
}
const regions: Record<string, { accounts: string; mail: string }> = {
  us: { accounts: "https://accounts.zoho.com", mail: "https://mail.zoho.com" },
  eu: { accounts: "https://accounts.zoho.eu", mail: "https://mail.zoho.eu" },
  in: { accounts: "https://accounts.zoho.in", mail: "https://mail.zoho.in" },
  au: {
    accounts: "https://accounts.zoho.com.au",
    mail: "https://mail.zoho.com.au",
  },
  jp: { accounts: "https://accounts.zoho.jp", mail: "https://mail.zoho.jp" },
};
function settings(region = process.env.ZOHO_REGION || "us") {
  const hosts = regions[region];
  if (!hosts)
    throw new HttpError(503, "Configure a supported Zoho data-center region");
  const clientId = process.env.ZOHO_CLIENT_ID,
    clientSecret = process.env.ZOHO_CLIENT_SECRET,
    redirectUri = process.env.ZOHO_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri)
    throw new HttpError(
      503,
      "Ask your administrator to configure the Zoho connection",
    );
  let redirect: URL;
  try {
    redirect = new URL(redirectUri);
  } catch {
    throw new HttpError(503, "The Zoho callback URL is invalid");
  }
  if (
    redirect.pathname !== "/api/zoho/callback" ||
    !(
      redirect.protocol === "https:" ||
      (redirect.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(redirect.hostname))
    ) ||
    redirect.username ||
    redirect.password ||
    redirect.search ||
    redirect.hash
  )
    throw new HttpError(503, "Use a secure Zoho callback URL");
  return { ...hosts, region, clientId, clientSecret, redirectUri };
}
const context = (business: string, userId: string, origin: string) => ({
  businessId: business,
  tenantId: userId,
  remoteBusinessId: "zoho-mail",
  origin,
});
async function requestJson(url: string, init: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new HttpError(502, "Zoho Mail is unavailable. Try again shortly.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new HttpError(502, "Zoho returned an empty response");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 2 * 1024 * 1024) {
      await reader.cancel();
      throw new HttpError(
        502,
        "Zoho response exceeds the supported message size",
      );
    }
    chunks.push(value);
  }
  let payload;
  try {
    // Node 22 supplies original JSON numeric tokens so Zoho's long IDs are never rounded.
    payload = JSON.parse(
      Buffer.concat(chunks).toString("utf8"),
      (key: string, value: unknown, source?: { source?: string }) => {
        if (
          ["accountId", "folderId", "messageId"].includes(key) &&
          typeof value === "number"
        ) {
          if (source?.source && /^\d+$/.test(source.source))
            return source.source;
          if (!Number.isSafeInteger(value))
            throw new Error("Unsafe mailbox ID");
          return String(value);
        }
        return value;
      },
    );
  } catch {
    throw new HttpError(502, "Zoho returned an unreadable response");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    throw new HttpError(502, "Zoho returned an invalid response");
  if (
    !response.ok ||
    payload.error ||
    (payload.status?.code && payload.status.code !== 200)
  )
    throw new HttpError(
      response.status === 401 ? 401 : 502,
      "Zoho could not authorize this request. Reconnect your mailbox if the problem continues.",
    );
  return payload;
}
export async function zohoStatus(u: User) {
  const connection = await db.zohoMailConnection.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: u.id } },
    select: { email: true, region: true, updatedAt: true },
  });
  let configured = false;
  try {
    settings();
    configured = true;
  } catch {
    /* Setup is optional. */
  }
  return { configured, connection };
}
export async function startZoho(u: User) {
  const c = settings(),
    state = randomBytes(32).toString("base64url");
  await db.session.deleteMany({
    where: { id: { startsWith: `zoho:${businessId()}:` }, userId: u.id },
  });
  await db.session.create({
    data: {
      id: `zoho:${businessId()}:${sessionHash(state)}`,
      userId: u.id,
      expiresAt: new Date(Date.now() + 600000),
    },
  });
  const url = new URL(`${c.accounts}/oauth/v2/auth`);
  url.search = new URLSearchParams({
    client_id: c.clientId,
    response_type: "code",
    redirect_uri: c.redirectUri,
    scope:
      "ZohoMail.accounts.READ,ZohoMail.messages.READ,ZohoMail.folders.READ",
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return { url: url.toString(), cookie: `${businessId()}.${state}` };
}
export async function finishZoho(
  u: User,
  query: URLSearchParams,
  cookie: string | undefined,
) {
  const [selected, savedState] = (cookie ?? "").split(".");
  const state = query.get("state"),
    code = query.get("code");
  if (
    !selected ||
    !state ||
    savedState !== state ||
    !code ||
    code.length > 2048 ||
    query.get("error")
  )
    throw new HttpError(
      400,
      "Zoho connection was canceled or expired. Start again from Settings.",
    );
  const result = await db.session.deleteMany({
    where: {
      id: `zoho:${selected}:${sessionHash(state)}`,
      userId: u.id,
      expiresAt: { gt: new Date() },
    },
  });
  if (!result.count)
    throw new HttpError(
      400,
      "Zoho connection expired. Start again from Settings.",
    );
  return withBusiness(u, selected, async (actor) => {
    const { portalContext } = await import("./team-portal");
    if ((await portalContext(actor)).portalOnly)
      throw new HttpError(403, "Workspace access is required");
    const c = settings();
    const tokens = await requestJson(`${c.accounts}/oauth/v2/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: c.clientId,
        client_secret: c.clientSecret,
        redirect_uri: c.redirectUri,
        code,
      }),
    });
    if (
      typeof tokens.access_token !== "string" ||
      typeof tokens.refresh_token !== "string"
    )
      throw new HttpError(
        502,
        "Zoho did not grant offline mailbox access. Reconnect and approve access.",
      );
    const accounts = await requestJson(`${c.mail}/api/accounts`, {
      headers: { Authorization: `Zoho-oauthtoken ${tokens.access_token}` },
    });
    if (!Array.isArray(accounts.data) || !accounts.data.length)
      throw new HttpError(502, "No Zoho mailbox is available for this account");
    const account =
      accounts.data.find(
        (item: { primaryEmailAddress?: string }) =>
          item.primaryEmailAddress?.toLowerCase() === actor.email.toLowerCase(),
      ) ?? accounts.data[0];
    const accountId = String(account.accountId ?? ""),
      email = String(
        account.primaryEmailAddress ??
          account.mailboxAddress ??
          account.accountName ??
          "",
      );
    if (
      !/^\d{1,30}$/.test(accountId) ||
      !email.includes("@") ||
      email.length > 250
    )
      throw new HttpError(502, "Zoho returned invalid mailbox details");
    const data = {
      accountId,
      email,
      region: c.region,
      sealedTokens: await seal(
        JSON.stringify({
          access: tokens.access_token,
          refresh: tokens.refresh_token,
        }),
        context(selected, actor.id, c.mail),
      ),
      expiresAt: new Date(
        Date.now() +
          Math.max(60, Math.min(Number(tokens.expires_in) || 3600, 86400)) *
            1000,
      ),
    };
    await db.zohoMailConnection.upsert({
      where: { businessId_userId: { businessId: selected, userId: actor.id } },
      create: { businessId: selected, userId: actor.id, ...data },
      update: data,
    });
    return { businessId: selected };
  });
}
async function access(connection: ZohoMailConnection) {
  const c = settings(connection.region),
    binding = context(connection.businessId, connection.userId, c.mail);
  const tokens = JSON.parse(
    await unseal({ ...binding, sealedToken: connection.sealedTokens }),
  );
  if (connection.expiresAt.getTime() > Date.now() + 60000)
    return { token: tokens.access, mail: c.mail };
  const next = await requestJson(`${c.accounts}/oauth/v2/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh,
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
  });
  if (typeof next.access_token !== "string")
    throw new HttpError(401, "Zoho access expired. Reconnect your mailbox.");
  await db.zohoMailConnection.updateMany({
    where: { id: connection.id, sealedTokens: connection.sealedTokens },
    data: {
      sealedTokens: await seal(
        JSON.stringify({ access: next.access_token, refresh: tokens.refresh }),
        binding,
      ),
      expiresAt: new Date(
        Date.now() +
          Math.max(60, Math.min(Number(next.expires_in) || 3600, 86400)) * 1000,
      ),
    },
  });
  return { token: next.access_token, mail: c.mail };
}
export async function zohoRead(
  u: User,
  resource: string,
  query: URLSearchParams,
) {
  if (resource === "status") return zohoStatus(u);
  const connection = await db.zohoMailConnection.findUnique({
    where: { businessId_userId: { businessId: businessId(), userId: u.id } },
  });
  if (!connection)
    throw new HttpError(409, "Connect your Zoho mailbox in Settings first");
  const { token, mail } = await access(connection),
    headers = { Authorization: `Zoho-oauthtoken ${token}` };
  const prefix = `${mail}/api/accounts/${connection.accountId}`;
  if (resource === "folders") {
    const payload = await requestJson(`${prefix}/folders`, { headers });
    return {
      folders: (Array.isArray(payload.data) ? payload.data : [])
        .slice(0, 100)
        .map((folder: Record<string, unknown>) => ({
          id: String(folder.folderId),
          name: String(folder.folderName ?? folder.path ?? "Folder"),
          type: String(folder.folderType ?? ""),
        })),
    };
  }
  const folder = query.get("folderId") ?? "";
  if (!/^\d{1,30}$/.test(folder))
    throw new HttpError(400, "Choose a mailbox folder");
  if (resource === "messages") {
    const page = Number(query.get("page") ?? 0);
    if (!Number.isInteger(page) || page < 0 || page > 1000)
      throw new HttpError(400, "Invalid mailbox page");
    const payload = await requestJson(
      `${prefix}/messages/view?${new URLSearchParams({ folderId: folder, start: String(page * 25 + 1), limit: "25", sortorder: "false" })}`,
      { headers },
    );
    const messages = (Array.isArray(payload.data) ? payload.data : [])
      .slice(0, 25)
      .map((message: Record<string, unknown>) => ({
        id: String(message.messageId),
        folderId: String(message.folderId ?? folder),
        subject: String(message.subject ?? "No subject").slice(0, 500),
        from: String(message.fromAddress ?? message.sender ?? "").slice(0, 500),
        summary: String(message.summary ?? "").slice(0, 1000),
        receivedAt: String(message.receivedTime ?? ""),
        unread: message.status === "0" || message.status === 0,
      }));
    return { messages, page, hasNext: messages.length === 25 };
  }
  if (resource === "message") {
    const id = query.get("id") ?? "";
    if (!/^\d{1,30}$/.test(id)) throw new HttpError(400, "Invalid message");
    const payload = await requestJson(
      `${prefix}/folders/${folder}/messages/${id}/content`,
      { headers },
    );
    if (typeof payload.data?.content !== "string")
      throw new HttpError(502, "Zoho returned an unreadable message");
    return { content: sanitizeZohoContent(payload.data.content) };
  }
  throw new HttpError(404, "Mailbox resource not found");
}
export async function disconnectZoho(u: User) {
  await db.zohoMailConnection.deleteMany({
    where: { businessId: businessId(), userId: u.id },
  });
  return { disconnected: true };
}
