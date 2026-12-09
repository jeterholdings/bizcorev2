import { db } from "@/lib/db";
import { withBusiness, accessibleBusinesses } from "@/lib/business-context";
import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  login,
  mutate,
  snapshot,
  HttpError,
} from "@/lib/service";
import { sessionHash } from "@/lib/password";
import { uploadEvidence, downloadEvidence } from "@/lib/files";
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
    if (req.method === "POST") {
      const origin = req.headers.get("origin");
      if (origin && origin !== req.nextUrl.origin)
        throw new HttpError(403, "Cross-origin request rejected");
      if (
        action !== "files" &&
        !req.headers.get("content-type")?.includes("application/json")
      )
        throw new HttpError(415, "JSON content type required");
      if (
        Number(req.headers.get("content-length") ?? 0) >
        (action === "files" ? 3 * 1024 * 1024 + 65536 : 100000)
      )
        throw new HttpError(413, "Request too large");
    }
    if (action === "jobs" && req.method === "POST")
      return NextResponse.json(await atdJob(req), {
        headers: { "Cache-Control": "no-store" },
      });
    if (action === "integrations/taxcore" && req.method === "POST")
      return NextResponse.json(await taxcoreWebhook(req));
    const token = req.cookies.get("bizcore_session")?.value;
    if (action === "login" && req.method === "POST") {
      const b = await req.json();
      const result = await login(
        b.email,
        b.password,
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
      req.method === "POST" && action !== "files" ? await req.json() : {};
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
            ownerId: user.id,
            name: body.name.trim(),
            industry: body.industry.trim(),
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
