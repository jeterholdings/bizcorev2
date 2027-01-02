-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "Funnel" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Funnel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunnelEnrollment" (
    "id" TEXT NOT NULL,
    "funnelId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Active',
    "consentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "config" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunnelMessage" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "ctaUrl" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "attemptedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'Queued',
    "providerId" TEXT,
    "error" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "FunnelMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunnelBooking" (
    "id" TEXT NOT NULL,
    "funnelId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "slot" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FunnelBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Funnel_businessId_idx" ON "Funnel"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelEnrollment_token_key" ON "FunnelEnrollment"("token");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelEnrollment_funnelId_email_key" ON "FunnelEnrollment"("funnelId", "email");

-- CreateIndex
CREATE INDEX "FunnelMessage_status_dueAt_idx" ON "FunnelMessage"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelMessage_enrollmentId_step_key" ON "FunnelMessage"("enrollmentId", "step");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelBooking_enrollmentId_key" ON "FunnelBooking"("enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "FunnelBooking_funnelId_slot_key" ON "FunnelBooking"("funnelId", "slot");

-- AddForeignKey
ALTER TABLE "FunnelEnrollment" ADD CONSTRAINT "FunnelEnrollment_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelMessage" ADD CONSTRAINT "FunnelMessage_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "FunnelEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelBooking" ADD CONSTRAINT "FunnelBooking_funnelId_fkey" FOREIGN KEY ("funnelId") REFERENCES "Funnel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunnelBooking" ADD CONSTRAINT "FunnelBooking_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "FunnelEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
