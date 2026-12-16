ALTER TABLE "Approval"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'Approval',
  ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'Normal',
  ADD COLUMN "center" TEXT,
  ADD COLUMN "taskId" TEXT;
ALTER TABLE "Notification" ADD COLUMN "approvalId" TEXT;
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_approvalId_fkey" FOREIGN KEY ("approvalId") REFERENCES "Approval"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Approval_taskId_idx" ON "Approval"("taskId");
CREATE INDEX "Notification_approvalId_idx" ON "Notification"("approvalId");
