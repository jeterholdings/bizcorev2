ALTER TABLE "Comment"
 ADD COLUMN "parentId" TEXT,
 ADD COLUMN "assigneeId" TEXT,
 ADD COLUMN "resolvedAt" TIMESTAMP(3),
 ADD COLUMN "resolvedById" TEXT,
 ADD COLUMN "reactions" JSONB NOT NULL DEFAULT '{}',
 ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
 ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "TaskUserPreference" (
 "taskId" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "following" BOOLEAN NOT NULL DEFAULT false,
 "favorite" BOOLEAN NOT NULL DEFAULT false,
 CONSTRAINT "TaskUserPreference_pkey" PRIMARY KEY ("taskId", "userId"),
 CONSTRAINT "TaskUserPreference_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TaskUserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "TaskAttachment" (
 "id" TEXT NOT NULL,
 "taskId" TEXT NOT NULL,
 "name" TEXT NOT NULL,
 "mime" TEXT NOT NULL,
 "size" INTEGER NOT NULL,
 "bytes" BYTEA NOT NULL,
 "uploadedBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TaskAttachment_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TaskAttachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "TaskAttachment_taskId_idx" ON "TaskAttachment"("taskId");
