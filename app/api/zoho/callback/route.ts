import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/service";
import { finishZoho } from "@/lib/zoho-mail";
import { HttpError } from "@/lib/errors";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const user = await authenticate(
    request.cookies.get("bizcore_session")?.value,
  );
  if (!user)
    return NextResponse.json(
      { error: "Sign in to BizCore before connecting Zoho" },
      { status: 401 },
    );
  try {
    const result = await finishZoho(
      user,
      request.nextUrl.searchParams,
      request.cookies.get("bizcore_zoho_state")?.value,
    );
    const response = NextResponse.redirect(
      new URL(
        `/?zoho=connected&businessId=${encodeURIComponent(result.businessId)}`,
        process.env.ZOHO_REDIRECT_URI || request.url,
      ),
    );
    response.cookies.delete("bizcore_zoho_state");
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof HttpError ? error.message : "Unable to connect Zoho",
      },
      { status: error instanceof HttpError ? error.status : 500 },
    );
  }
}
