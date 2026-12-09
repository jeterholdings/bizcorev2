-- DropIndex
DROP INDEX "Business_name_key";

-- DropIndex
DROP INDEX "Invoice_externalReference_key";

-- AlterTable
ALTER TABLE "Approval" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "Audit" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "ownerId" TEXT;

-- AlterTable
ALTER TABLE "IntegrationOutbox" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "businessId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "managerId" TEXT;

-- AlterTable
ALTER TABLE "WeeklyReport" ADD COLUMN     "businessId" TEXT;

-- CreateTable
CREATE TABLE "BusinessMembership" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "center" TEXT NOT NULL,
    "centerAccess" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessMembership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BusinessMembership_userId_active_idx" ON "BusinessMembership"("userId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessMembership_businessId_userId_key" ON "BusinessMembership"("businessId", "userId");

-- CreateIndex
CREATE INDEX "Approval_businessId_idx" ON "Approval"("businessId");

-- CreateIndex
CREATE INDEX "Attendance_businessId_idx" ON "Attendance"("businessId");

-- CreateIndex
CREATE INDEX "Audit_businessId_idx" ON "Audit"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Business_ownerId_name_key" ON "Business"("ownerId", "name");

-- CreateIndex
CREATE INDEX "IntegrationOutbox_businessId_idx" ON "IntegrationOutbox"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_businessId_externalReference_key" ON "Invoice"("businessId", "externalReference");

-- CreateIndex
CREATE INDEX "Message_businessId_idx" ON "Message"("businessId");

-- CreateIndex
CREATE INDEX "Notification_businessId_idx" ON "Notification"("businessId");

-- CreateIndex
CREATE INDEX "WeeklyReport_businessId_idx" ON "WeeklyReport"("businessId");

-- AddForeignKey
ALTER TABLE "Business" ADD CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMembership" ADD CONSTRAINT "BusinessMembership_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMembership" ADD CONSTRAINT "BusinessMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Claim the original single-executive portfolio only when ownership is unambiguous.
-- If several executives already exist, unowned businesses stay quarantined for explicit assignment.
UPDATE "Business" SET "ownerId"=(SELECT id FROM "User" WHERE role='EXECUTIVE' AND active=true LIMIT 1)
WHERE "ownerId" IS NULL AND (SELECT count(*) FROM "User" WHERE role='EXECUTIVE' AND active=true)=1;
UPDATE "User" SET "managerId"=(SELECT id FROM "User" WHERE role='EXECUTIVE' AND active=true LIMIT 1)
WHERE role<>'EXECUTIVE' AND "managerId" IS NULL AND (SELECT count(*) FROM "User" WHERE role='EXECUTIVE' AND active=true)=1;
-- Existing data is assigned only through explicit parent references, never by an actor's current business.
UPDATE "Approval" a SET "businessId"=r."businessId" FROM "Record" r WHERE a."recordId"=r.id AND a."businessId" IS NULL;
UPDATE "Notification" n SET "businessId"=t."businessId" FROM "Task" t WHERE n."taskId"=t.id AND n."businessId" IS NULL;
UPDATE "IntegrationOutbox" o SET "businessId"=i."businessId" FROM "Invoice" i WHERE o."entityId"=i.id AND o."businessId" IS NULL;
UPDATE "IntegrationOutbox" o SET "businessId"=c."businessId" FROM "ServiceCase" s JOIN "Contact" c ON s."contactId"=c.id WHERE o."entityId"=s.id AND o."businessId" IS NULL;
