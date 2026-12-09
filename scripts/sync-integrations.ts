import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
const selectedEvent = process.argv
  .find((v) => v.startsWith("--event="))
  ?.slice(8);
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
try {
  if (!process.env.INTEGRATION_BUSINESS_ID)
    throw new Error(
      "Set INTEGRATION_BUSINESS_ID before delivering business status events",
    );
  for (const event of await db.integrationOutbox.findMany({
    where: {
      status: { not: "Delivered" },
      businessId: process.env.INTEGRATION_BUSINESS_ID,
      ...(selectedEvent ? { id: selectedEvent } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  })) {
    const target = event.topic.startsWith("service.")
      ? process.env.SERVICE_CALLBACK_URL
      : process.env.TAXCORE_CALLBACK_URL;
    const secret = event.topic.startsWith("service.")
      ? process.env.SERVICE_CALLBACK_SECRET
      : process.env.TAXCORE_CALLBACK_SECRET;
    if (!target || !secret) {
      console.log(`${event.id}: pending connection`);
      continue;
    }
    const url = new URL(target);
    if (url.protocol !== "https:" && url.hostname !== "127.0.0.1")
      throw new Error("Callback must use HTTPS");
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
          "Idempotency-Key": event.id,
        },
        body: JSON.stringify({
          id: event.id,
          type: event.topic,
          data: event.payload,
        }),
      });
      if (!response.ok) throw new Error(`Receiver returned ${response.status}`);
      await db.integrationOutbox.update({
        where: { id: event.id },
        data: { status: "Delivered", deliveredAt: new Date(), lastError: "" },
      });
    } catch (e) {
      await db.integrationOutbox.update({
        where: { id: event.id },
        data: {
          status: "Retry pending",
          lastError: e instanceof Error ? e.message : "Delivery failed",
        },
      });
      process.exitCode = 1;
    }
  }
} finally {
  await db.$disconnect();
}
