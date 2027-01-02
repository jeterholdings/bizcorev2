import { NextRequest, NextResponse } from "next/server";
import {
  captureFunnel,
  confirmFunnelBooking,
  unsubscribeFunnel,
} from "@/lib/funnels";
import { HttpError } from "@/lib/errors";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  try {
    const { path } = await ctx.params;
    const [action, id] = path;
    if (path.length !== 2 || !id || id.length > 100)
      throw new HttpError(404, "Unavailable");
    if (req.method === "GET" && action === "unsubscribe")
      return new NextResponse(
        '<!doctype html><title>Unsubscribe</title><form method="post"><button>Unsubscribe from marketing email</button></form>',
        {
          headers: { "Content-Type": "text/html", "Cache-Control": "no-store" },
        },
      );
    if (req.method !== "POST") throw new HttpError(405, "POST required");
    const origin = req.headers.get("origin");
    if (
      origin &&
      origin !== req.nextUrl.origin &&
      !(
        req.nextUrl.hostname === "localhost" &&
        origin === `${req.nextUrl.protocol}//${req.headers.get("host")}`
      )
    )
      throw new HttpError(403, "Cross-origin request rejected");
    if (action === "unsubscribe") {
      await unsubscribeFunnel(id);
      return new NextResponse(
        "<!doctype html><title>Unsubscribed</title><p>You have been unsubscribed.</p>",
        {
          headers: { "Content-Type": "text/html", "Cache-Control": "no-store" },
        },
      );
    }
    if (!req.headers.get("content-type")?.includes("application/json"))
      throw new HttpError(415, "JSON required");
    if (Number(req.headers.get("content-length") ?? 0) > 10000)
      throw new HttpError(413, "Request too large");
    const reader = req.body?.getReader();
    let raw = "",
      bytes = 0;
    const decoder = new TextDecoder();
    if (reader) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 10000) {
            await reader.cancel();
            throw new HttpError(413, "Request too large");
          }
          raw += decoder.decode(value, { stream: true });
        }
        raw += decoder.decode();
      } finally {
        reader.releaseLock();
      }
    }
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      throw new HttpError(400, "Invalid JSON");
    }
    if (!b || typeof b !== "object" || Array.isArray(b))
      throw new HttpError(400, "Invalid request");
    const result =
      action === "capture"
        ? await captureFunnel(id, b)
        : action === "book"
          ? await confirmFunnelBooking(id, String(b.slot ?? ""))
          : null;
    if (!result) throw new HttpError(404, "Unavailable");
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    const conflict = (e as { code?: string }).code === "P2002";
    return NextResponse.json(
      {
        error:
          e instanceof HttpError
            ? e.message
            : conflict
              ? "This time was just booked. Choose another time."
              : "Unable to complete request",
      },
      { status: e instanceof HttpError ? e.status : conflict ? 409 : 500 },
    );
  }
}
export const GET = handle;
export const POST = handle;
