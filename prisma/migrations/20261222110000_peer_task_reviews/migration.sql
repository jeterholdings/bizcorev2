CREATE TABLE "TaskReviewRequest" (
 "id" TEXT NOT NULL,
 "taskId" TEXT NOT NULL,
 "requesterId" TEXT NOT NULL,
 "reviewerId" TEXT NOT NULL,
 "instructions" TEXT NOT NULL,
 "links" TEXT[] NOT NULL,
 "dueDate" TIMESTAMP(3),
 "status" TEXT NOT NULL DEFAULT 'Pending',
 "response" TEXT NOT NULL DEFAULT '',
 "respondedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 1,
 CONSTRAINT "TaskReviewRequest_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TaskReviewRequest_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TaskReviewRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TaskReviewRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "TaskReviewRequest_taskId_status_idx" ON "TaskReviewRequest"("taskId", "status");
CREATE INDEX "TaskReviewRequest_reviewerId_status_idx" ON "TaskReviewRequest"("reviewerId", "status");
