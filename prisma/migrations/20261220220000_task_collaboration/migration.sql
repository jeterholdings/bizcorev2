ALTER TABLE "Business" ADD COLUMN "taskStatusOptions" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "taskStatusVersion" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Task" ADD COLUMN "assigneeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "reviewOutcome" TEXT NOT NULL DEFAULT '', ADD COLUMN "statusLabel" TEXT NOT NULL DEFAULT '', ADD COLUMN "parentTaskId" TEXT, ADD COLUMN "checklist" JSONB NOT NULL DEFAULT '[]', ADD COLUMN "milestones" JSONB NOT NULL DEFAULT '[]';
UPDATE "Task" SET "assigneeIds" = ARRAY["assigneeId"];
ALTER TABLE "Comment" ADD COLUMN "mentionIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentTaskId_fkey" FOREIGN KEY ("parentTaskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Task_parentTaskId_idx" ON "Task"("parentTaskId");
CREATE INDEX "Task_businessId_archived_idx" ON "Task"("businessId", "archived");
