-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "importReference" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "reminderKey" TEXT;

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "marketingOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxcoreAudience" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MarketingDelivery" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "contactId" TEXT,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "previewText" TEXT NOT NULL DEFAULT '',
    "cta" TEXT NOT NULL DEFAULT '',
    "ctaUrl" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'Queued',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "attemptedAt" TIMESTAMP(3),
    "leaseUntil" TIMESTAMP(3),
    "providerId" TEXT,
    "sentAt" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    "unsubscribeToken" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketingSuppression" (
    "businessId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketingSuppression_pkey" PRIMARY KEY ("businessId","email")
);

-- CreateTable
CREATE TABLE "ScheduleSeries" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT,
    "frequency" TEXT NOT NULL,
    "preparationDays" INTEGER NOT NULL DEFAULT 0,
    "sourceKey" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "archived" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ScheduleSeries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketingDelivery_unsubscribeToken_key" ON "MarketingDelivery"("unsubscribeToken");

-- CreateIndex
CREATE INDEX "MarketingDelivery_businessId_createdAt_idx" ON "MarketingDelivery"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketingDelivery_status_scheduledAt_idx" ON "MarketingDelivery"("status", "scheduledAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketingDelivery_campaignId_email_key" ON "MarketingDelivery"("campaignId", "email");

-- CreateIndex
CREATE INDEX "ScheduleSeries_businessId_archived_idx" ON "ScheduleSeries"("businessId", "archived");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduleSeries_businessId_sourceKey_key" ON "ScheduleSeries"("businessId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "Task_businessId_importReference_key" ON "Task"("businessId", "importReference");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_reminderKey_key" ON "Notification"("reminderKey");

-- AddForeignKey
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketingSuppression" ADD CONSTRAINT "MarketingSuppression_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleSeries" ADD CONSTRAINT "ScheduleSeries_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

