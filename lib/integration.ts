import { withBusiness } from "./business-context";
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { financeAccess } from "./config";
import { HttpError } from "./errors";
import { revisionMutation } from "./revisions";
export async function taxcoreWebhook(req: Request) {
  const secret = process.env.TAXCORE_WEBHOOK_SECRET,
    userId = process.env.TAXCORE_INTEGRATION_USER_ID;
  if (!secret || secret.length < 32 || !userId)
    throw new HttpError(503, "TaxCore integration is not configured");
  const supplied =
    req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const a = Buffer.from(secret),
    b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    throw new HttpError(401, "Invalid integration credentials");
  const u = await db.user.findUnique({ where: { id: userId } });
  if (!u?.active)
    throw new HttpError(
      503,
      "Configured integration identity lacks Finance access",
    );
  const body = await req.json();
  if (body.type !== "invoice.created")
    throw new HttpError(400, "Supported event type: invoice.created");
  if (typeof body.invoice?.businessId !== "string" || !body.invoice.businessId)
    throw new HttpError(400, "Invoice business workspace is required");
  return withBusiness(u, body.invoice.businessId, async (actor) => {
    if (!financeAccess(actor))
      throw new HttpError(
        503,
        "Configured integration identity lacks Finance access in this business",
      );
    return revisionMutation(actor, "invoices", body.invoice);
  });
}
