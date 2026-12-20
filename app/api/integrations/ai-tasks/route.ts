import { receiveAiTask } from "@/lib/task-api";
import { HttpError } from "@/lib/errors";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    return Response.json(await receiveAiTask(request), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof HttpError ? error.message : "Unable to create task",
      },
      { status: error instanceof HttpError ? error.status : 500 },
    );
  }
}
