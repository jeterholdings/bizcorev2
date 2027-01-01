-- Existing inbox history must never become an outbound email backlog.
ALTER TABLE "Notification"
  ADD COLUMN "emailStatus" TEXT NOT NULL DEFAULT 'Skipped',
  ADD COLUMN "emailAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "emailNextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "emailSentAt" TIMESTAMP(3),
  ADD COLUMN "emailError" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Notification" ALTER COLUMN "emailStatus" SET DEFAULT 'Pending';
CREATE INDEX "Notification_emailStatus_emailNextAttemptAt_idx"
  ON "Notification"("emailStatus", "emailNextAttemptAt");
