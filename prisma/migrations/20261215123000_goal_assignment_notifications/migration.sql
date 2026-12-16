ALTER TABLE "Notification" ADD COLUMN "recordId" TEXT;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Notification_recordId_idx" ON "Notification"("recordId");
