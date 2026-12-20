CREATE TABLE "AtdIntakeReceipt" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "intakeId" TEXT NOT NULL,
    "preferredMemberId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Pending review',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AtdIntakeReceipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AtdIntakeReceipt_businessId_eventId_key"
ON "AtdIntakeReceipt"("businessId", "eventId");

ALTER TABLE "AtdIntakeReceipt" ADD CONSTRAINT "AtdIntakeReceipt_businessId_fkey"
FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
