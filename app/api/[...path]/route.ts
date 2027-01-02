import { funnelAdmin } from "@/lib/funnels";
import { startZoho, zohoRead, disconnectZoho } from "@/lib/zoho-mail";
import { portalRestriction, portalContext } from "@/lib/team-portal";
import { initialWorkspaceConfig } from "@/lib/workspace-capabilities";
import {
  operationsRead,
  operationsMutation,
  receiveLifeIntake,
  operationsJob,
} from "@/lib/operations";
import { industryKey } from "@/lib/industries";
import { db } from "@/lib/db";
import { withBusiness, accessibleBusinesses } from "@/lib/business-context";
import { after, NextRequest, NextResponse } from "next/server";
import { processNotificationEmails } from "@/lib/notification-email";
import {
  authenticate,
  login,
  mutate,
  snapshot,
  HttpError,
} from "@/lib/service";
import { sessionHash } from "@/lib/password";
import { demoCredentials } from "@/lib/demo-sign-in";
import { uploadTaskFile, downloadTaskFile } from "@/lib/task-files";
import { uploadEvidence, downloadEvidence } from "@/lib/files";
import { runWorkspaceJobs } from "@/lib/planning";
import {
  marketingUnsubscribe,
  receiveTaxCoreAudience,
} from "@/lib/marketing-email";
import { taxcoreWebhook } from "@/lib/integration";
import {
  atdStatus,
  atdConnect,
  atdRefresh,
  atdDisconnect,
  atdJob,
} from "@/lib/atd-connection";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path } = await ctx.params;
    const action = path.join("/");
    if (
      ["workspace-jobs", "notification-jobs", "funnel-jobs"].includes(action) &&
      req.method === "GET"
    )
      return NextResponse.json(
        await runWorkspaceJobs(
          req,
          action === "notification-jobs",
          action === "funnel-jobs",
        ),
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    if (path[0] === "marketing-unsubscribe" && path.length === 2) {
      const [_, token] = path;
      const headers = {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      };
      if (req.method === "POST") {
        await marketingUnsubscribe(token);
        return new NextResponse(
          "<!doctype html><title>Unsubscribed</title><p>You have been unsubscribed from marketing email.</p>",
          { headers },
        );
      }
      return new NextResponse(
        '<!doctype html><title>Unsubscribe</title><form method="post"><button>Unsubscribe from marketing email</button></form>',
        { headers },
      );
    }
    if (req.method === "POST") {
      const origin = req.headers.get("origin");
      const host = req.headers.get("host");
      // Next.js normalizes the documented loopback address to localhost.
      const expectedOrigin =
        req.nextUrl.hostname === "localhost" &&
        /^127\.0\.0\.1(?::\d+)?$/.test(host ?? "")
          ? `${req.nextUrl.protocol}//${host}`
          : req.nextUrl.origin;
      if (origin && origin !== expectedOrigin)
        throw new HttpError(403, "Cross-origin request rejected");
      if (
        !["files", "task-files"].includes(action) &&
        !req.headers.get("content-type")?.includes("application/json")
      )
        throw new HttpError(415, "JSON content type required");
      if (
        Number(req.headers.get("content-length") ?? 0) >
        (["files", "task-files"].includes(action)
          ? 3 * 1024 * 1024 + 65536
          : action === "operations/ceo-command"
            ? 4_400_000
            : action === "personal-workspace"
              ? 300000
              : 100000)
      )
        throw new HttpError(413, "Request too large");
    }
    if (action === "jobs" && req.method === "POST")
      return NextResponse.json(await atdJob(req), {
        headers: { "Cache-Control": "no-store" },
      });
    if (action === "integrations/taxcore" && req.method === "POST")
      return NextResponse.json(await taxcoreWebhook(req));
    if (action === "integrations/taxcore-audience" && req.method === "POST")
      return NextResponse.json(await receiveTaxCoreAudience(req), {
        headers: { "Cache-Control": "no-store" },
      });
    if (action === "integrations/life-intake" && req.method === "POST")
      return NextResponse.json(await receiveLifeIntake(req), {
        headers: { "Cache-Control": "no-store" },
      });
    if (action === "operations-jobs" && req.method === "POST")
      return NextResponse.json(await operationsJob(req), {
        headers: { "Cache-Control": "no-store" },
      });
    const token = req.cookies.get("bizcore_session")?.value;
    if (
      req.method === "POST" &&
      (action === "login" || action === "demo-login")
    ) {
      const b = await req.json();
      const credentials =
        action === "demo-login" ? demoCredentials(b?.account) : b;
      if (!credentials) throw new HttpError(404, "Sign-in option unavailable");
      const result = await login(
        credentials.email,
        credentials.password,
        req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local",
      );
      const response = NextResponse.json({ user: result.user });
      response.cookies.set("bizcore_session", result.token, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.nextUrl.protocol === "https:",
        path: "/",
        maxAge: 86400,
      });
      return response;
    }
    const user = await authenticate(token);
    if (!user) throw new HttpError(401, "Please sign in");
    if (req.method === "GET" && action === "account")
      return NextResponse.json(
        {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            center: user.center,
            title: user.title,
            active: user.active,
            weeklyHours: user.weeklyHours,
            centerAccess: user.centerAccess,
          },
          businesses: await accessibleBusinesses(user),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    const body =
      req.method === "POST" && !["files", "task-files"].includes(action)
        ? await req.json()
        : {};
    if (req.method === "POST" && ["logout", "password"].includes(action)) {
      const response = NextResponse.json(
        await mutate(user, action, {
          ...body,
          sessionId: token ? sessionHash(token) : "",
        }),
      );
      response.cookies.delete("bizcore_session");
      return response;
    }
    if (req.method === "POST" && action === "businesses" && !body.id) {
      if (user.role !== "EXECUTIVE")
        throw new HttpError(
          403,
          "Only an executive can create a business workspace",
        );
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.length > 200 ||
        typeof body.industry !== "string" ||
        !body.industry.trim() ||
        body.industry.length > 200
      )
        throw new HttpError(
          400,
          "Business name and industry are required (maximum 200 characters)",
        );
      return NextResponse.json(
        await db.business.create({
          data: {
            workspaceConfig: initialWorkspaceConfig({
              teamSize: String(body.teamSize || "Unspecified"),
              operatingModel: String(body.operatingModel || "Unspecified"),
            }) as import("@prisma/client").Prisma.InputJsonValue,
            ownerId: user.id,
            name: body.name.trim(),
            industry: body.industry.trim(),
            industryKey: industryKey(body.industry),
            description:
              typeof body.description === "string"
                ? body.description.slice(0, 10000)
                : "",
          },
        }),
      );
    }
    return await withBusiness(
      user,
      req.headers.get("x-bizcore-business") ??
        req.nextUrl.searchParams.get("businessId") ??
        undefined,
      async (actor) => {
        await portalRestriction(actor, action, req.method);
        if (req.method === "POST" || action === "workspace")
          after(async () => {
            try {
              await processNotificationEmails();
            } catch {
              console.error(
                "Notification email worker failed; queued notifications will be retried",
              );
            }
          });
        if (action === "portal-context" && req.method === "GET")
          return NextResponse.json(await portalContext(actor), {
            headers: { "Cache-Control": "private, no-store" },
          });
        if (
          action === "workspace" &&
          req.method === "GET" &&
          (await portalContext(actor)).portalOnly
        )
          return NextResponse.json(
            {
              portalOnly: true,
              activeBusinessId: (await portalContext(actor)).businessId,
            },
            { headers: { "Cache-Control": "private, no-store" } },
          );
        if (action === "funnels" && ["GET", "POST"].includes(req.method))
          return NextResponse.json(await funnelAdmin(actor, req.method, body), {
            headers: { "Cache-Control": "private, no-store" },
          });
        if (path[0] === "operations" && path.length === 2) {
          if (req.method === "GET" && path[1] === "ceo-file")
            return (await import("@/lib/atd-workspace")).ceoMigrationFile(
              actor,
              req.nextUrl.searchParams,
            );
          const result =
            req.method === "GET"
              ? await operationsRead(actor, path[1], req.nextUrl.searchParams)
              : await operationsMutation(actor, path[1], body);
          return NextResponse.json(result, {
            headers: { "Cache-Control": "private, no-store" },
          });
        }
        if (path[0] === "zoho" && path.length === 2) {
          if (req.method === "GET")
            return NextResponse.json(
              await zohoRead(actor, path[1], req.nextUrl.searchParams),
              { headers: { "Cache-Control": "private, no-store" } },
            );
          if (req.method === "POST" && path[1] === "connect") {
            const result = await startZoho(actor);
            const response = NextResponse.json(
              { url: result.url },
              { headers: { "Cache-Control": "no-store" } },
            );
            response.cookies.set("bizcore_zoho_state", result.cookie, {
              httpOnly: true,
              secure: process.env.NODE_ENV === "production",
              sameSite: "lax",
              path: "/api/zoho/callback",
              maxAge: 600,
            });
            return response;
          }
          if (req.method === "POST" && path[1] === "disconnect")
            return NextResponse.json(await disconnectZoho(actor));
        }
        if (action === "atd/status" && req.method === "GET")
          return NextResponse.json(await atdStatus(actor), {
            headers: { "Cache-Control": "private, no-store" },
          });
        if (
          req.method === "POST" &&
          ["atd/connect", "atd/refresh", "atd/disconnect"].includes(action)
        ) {
          const result =
            action === "atd/connect"
              ? await atdConnect(actor, body)
              : action === "atd/refresh"
                ? await atdRefresh(actor)
                : await atdDisconnect(actor);
          return NextResponse.json(result, {
            headers: { "Cache-Control": "private, no-store" },
          });
        }
        if (
          req.method === "GET" &&
          path[0] === "task-files" &&
          path.length === 2
        )
          return downloadTaskFile(
            path[1],
            actor,
            req.nextUrl.searchParams.get("preview") === "1",
          );
        if (req.method === "POST" && action === "task-files")
          return NextResponse.json(await uploadTaskFile(req, actor));
        if (req.method === "GET" && path[0] === "files" && path.length === 2)
          return await downloadEvidence(path[1], actor);
        if (req.method === "POST" && action === "files")
          return NextResponse.json(await uploadEvidence(req, actor));
        if (req.method === "GET" && action === "workspace")
          return NextResponse.json(await snapshot(actor), {
            headers: { "Cache-Control": "no-store" },
          });
        if (req.method === "POST")
          return NextResponse.json(await mutate(actor, action, body));
        throw new HttpError(404, "Route not found");
      },
    );
    throw new HttpError(404, "Route not found");
  } catch (error) {
    if (error instanceof HttpError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    if (error instanceof SyntaxError)
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    if ((error as { code?: string }).code === "P2002")
      return NextResponse.json(
        { error: "That email or name is already in use" },
        { status: 409 },
      );
    console.error(error);
    return NextResponse.json(
      { error: "Unable to save. Check the database connection and try again." },
      { status: 500 },
    );
  }
}
export const GET = handle;
export const POST = handle;
