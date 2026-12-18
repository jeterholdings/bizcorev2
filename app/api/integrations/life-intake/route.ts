import { receiveAtdIntake } from "@/lib/atd-intake";
import { HttpError } from "@/lib/errors";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await receiveAtdIntake(request), { headers });
  } catch (error) {
    if (error instanceof HttpError)
      return Response.json(
        { error: error.message },
        { status: error.status, headers },
      );
    return Response.json(
      { error: "ATD intake receipt could not be saved" },
      { status: 503, headers },
    );
  }
}
