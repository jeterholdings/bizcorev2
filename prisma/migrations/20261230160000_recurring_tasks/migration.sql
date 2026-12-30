ALTER TABLE "Task" ADD COLUMN "recurrence" TEXT NOT NULL DEFAULT 'None',
ADD COLUMN "recurrenceSourceId" TEXT;
CREATE UNIQUE INDEX "Task_recurrenceSourceId_key" ON "Task"("recurrenceSourceId");
