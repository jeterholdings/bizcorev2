import { db } from "./db";
import { randomUUID } from "node:crypto";
import { withBusiness } from "./business-context";
import { popupTask } from "./task-popup-service";
import { HttpError } from "./errors";
import { provider, sendEmail } from "./marketing-email";

/** Inbox rows are the outbox: transaction rollbacks cannot send email. */
export async function processNotificationEmails(limit = 20, ids?: string[]) {
  const settings = provider();
  if (!settings) return { processed: 0, configured: false };
  const now = new Date();
  const due = {
    emailStatus: { in: ["Pending", "Sending"] },
    emailNextAttemptAt: { lte: now },
  };
  const rows = await db.notification.findMany({
    where: { ...due, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: Math.max(1, Math.min(limit, 40)),
    include: { user: true },
  });
  let processed = 0;
  for (const row of rows) {
    const leaseToken = randomUUID();
    const firstAttemptAt = row.emailFirstAttemptAt ?? new Date();
    // A conditional lease prevents concurrent requests/workers sending the same row.
    const claimed = await db.notification.updateMany({
      where: { id: row.id, emailAttempts: row.emailAttempts, ...due },
      data: {
        emailStatus: "Sending",
        emailAttempts: { increment: 1 },
        emailNextAttemptAt: new Date(Date.now() + 120_000),
        emailFirstAttemptAt: firstAttemptAt,
        emailLeaseToken: leaseToken,
      },
    });
    if (!claimed.count) continue;
    const lease = {
      id: row.id,
      emailStatus: "Sending",
      emailLeaseToken: leaseToken,
    };
    try {
      if (
        row.emailAttempts >= 8 ||
        Date.now() - firstAttemptAt.getTime() >= 23 * 3600_000
      ) {
        await db.notification.updateMany({
          where: lease,
          data: {
            emailStatus: "Failed",
            emailError: "Notification email retry window expired",
          },
        });
        continue;
      }
      let allowed = false;
      if (row.user.active && row.businessId) {
        try {
          allowed = await withBusiness(
            row.user,
            row.businessId,
            async (actor) => {
              if (row.taskId) await popupTask(actor, row.taskId);
              return true;
            },
          );
        } catch (error) {
          if (!(
            error instanceof HttpError && [403, 404].includes(error.status)
          ))
            throw error;
        }
      }
      if (!allowed) {
        await db.notification.updateMany({
          where: lease,
          data: { emailStatus: "Skipped" },
        });
        continue;
      }
      const url = new URL("/", settings.origin);
      url.searchParams.set("business", row.businessId!);
      if (row.taskId) url.searchParams.set("task", row.taskId);
      // Retry the exact same provider request, even when app settings change.
      const content = {
        email: row.user.email,
        subject: `BizCore · ${row.title.replace(/[\r\n]/g, " ").slice(0, 240)}`,
        body: row.title,
        previewText: "You have a new workspace notification",
        cta: row.taskId ? "Open task" : "Open workspace",
        ctaUrl: url.toString(),
      };
      type Payload = typeof content & { from: string; footer: string };
      const payload: Payload = row.emailPayload
        ? (row.emailPayload as Payload)
        : {
            ...content,
            from: settings.from,
            footer: settings.footer,
          };
      if (payload.email !== row.user.email) {
        await db.notification.updateMany({
          where: lease,
          data: {
            emailStatus: "Skipped",
            emailError: "Recipient email changed during delivery",
          },
        });
        continue;
      }
      if (!row.emailPayload) {
        const saved = await db.notification.updateMany({
          where: lease,
          data: { emailPayload: payload },
        });
        if (!saved.count) continue;
      }
      const providerId = await sendEmail(
        { ...settings, from: payload.from, footer: payload.footer },
        payload,
        `notification/${row.id}`,
      );
      await db.notification.updateMany({
        where: lease,
        data: {
          emailStatus: "Sent",
          emailSentAt: new Date(),
          emailProviderId: providerId,
          emailError: "",
        },
      });
      processed++;
    } catch {
      // Keep errors free of provider responses, recipient addresses and credentials.
      // Stop within the provider's 24-hour idempotency window.
      const attempts = row.emailAttempts + 1;
      await db.notification.updateMany({
        where: lease,
        data: {
          emailStatus:
            attempts >= 8 ||
            Date.now() - firstAttemptAt.getTime() >= 23 * 3600_000
              ? "Failed"
              : "Pending",
          emailNextAttemptAt: new Date(
            Date.now() + Math.min(3600, 60 * 2 ** attempts) * 1000,
          ),
          emailError: "Notification email delivery failed",
        },
      });
    }
  }
  return { processed, configured: true };
}
