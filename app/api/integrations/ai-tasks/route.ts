import { receiveAiTask } from "@/lib/task-api";
import { HttpError } from "@/lib/errors";
import { after } from "next/server";
import { processNotificationEmails } from "@/lib/notification-email";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const result = await receiveAiTask(request);
    after(async () => {
      try {
        await processNotificationEmails();
      } catch {
        console.error(
          "Notification email worker failed; queued notifications will be retried",
        );
      }
    });
    return Response.json(result, {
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
