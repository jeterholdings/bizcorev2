-- CreateTable
CREATE TABLE "AtdConnection" (
    "businessId" TEXT NOT NULL,
    "remoteBusinessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "sealedToken" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'Connected',
    "data" JSONB,
    "etag" TEXT NOT NULL DEFAULT '',
    "lastCheckedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT NOT NULL DEFAULT '',
    "syncStartedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtdConnection_pkey" PRIMARY KEY ("businessId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AtdConnection_remoteBusinessId_key" ON "AtdConnection"("remoteBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "AtdConnection_origin_tenantId_key" ON "AtdConnection"("origin", "tenantId");

-- AddForeignKey
ALTER TABLE "AtdConnection" ADD CONSTRAINT "AtdConnection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
