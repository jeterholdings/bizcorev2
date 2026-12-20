import { taskActionSchema } from "@/lib/task-api";
export function GET(request: Request) {
  return Response.json(
    taskActionSchema(
      process.env.BIZCORE_PUBLIC_ORIGIN || new URL(request.url).origin,
    ),
  );
}
