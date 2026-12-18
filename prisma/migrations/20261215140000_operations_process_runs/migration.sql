ALTER TABLE "Task" ADD COLUMN "processRecordId" TEXT, ADD COLUMN "processRevision" TEXT, ADD COLUMN "processRunKey" TEXT;
ALTER TABLE "Task" ADD CONSTRAINT "Task_processRecordId_fkey" FOREIGN KEY ("processRecordId") REFERENCES "Record"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Task_businessId_processRunKey_key" ON "Task"("businessId", "processRunKey");
CREATE INDEX "Task_processRecordId_idx" ON "Task"("processRecordId");
CREATE TABLE "TaskProcessStep" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "requiresEvidence" BOOLEAN NOT NULL DEFAULT false,
  "done" BOOLEAN NOT NULL DEFAULT false,
  "evidence" TEXT NOT NULL DEFAULT '',
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "TaskProcessStep_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaskProcessStep_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TaskProcessStep_taskId_position_key" ON "TaskProcessStep"("taskId", "position");
