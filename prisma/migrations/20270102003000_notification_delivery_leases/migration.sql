ALTER TABLE "Notification"
  ADD COLUMN "emailFirstAttemptAt" TIMESTAMP(3),
  ADD COLUMN "emailProviderId" TEXT,
  ADD COLUMN "emailPayload" JSONB,
  ADD COLUMN "emailLeaseToken" TEXT;
