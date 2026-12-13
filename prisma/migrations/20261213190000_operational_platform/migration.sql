-- CreateTable
CREATE TABLE "OperationalSettings" (
    "businessId" TEXT NOT NULL,
    "taxPreview" BOOLEAN NOT NULL DEFAULT false,
    "financeSync" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationalSettings_pkey" PRIMARY KEY ("businessId")
);

-- CreateTable
CREATE TABLE "CapabilityGrant" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CapabilityGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalEntityLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalEntityLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxReturnProjection" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "intakeId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "taxYear" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sourceUpdatedAt" TIMESTAMP(3) NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaxReturnProjection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxFinanceImport" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "clientId" TEXT,
    "taxYear" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaxFinanceImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationSyncState" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "cursor" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "runId" TEXT,
    "lastCompletedAt" TIMESTAMP(3),
    "lastError" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationSyncState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationCommand" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "expectedRevision" INTEGER,
    "idempotencyKey" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "nextAttemptAt" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    "resultReference" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationInbox" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Pending review',
    "intakeId" TEXT NOT NULL,
    "preferredMemberId" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IntegrationInbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalMemberLink" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "externalMemberId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teamId" TEXT NOT NULL DEFAULT '',
    "leaderMemberId" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PortalMemberLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PortalRequest" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL DEFAULT '',
    "leaderMemberId" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'Awaiting source integration',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DashboardPreference" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dashboard" TEXT NOT NULL DEFAULT 'management',
    "widgets" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardPreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CapabilityGrant_businessId_userId_key" ON "CapabilityGrant"("businessId", "userId");

-- CreateIndex
CREATE INDEX "ExternalEntityLink_businessId_localId_idx" ON "ExternalEntityLink"("businessId", "localId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalEntityLink_businessId_tenantId_kind_externalId_key" ON "ExternalEntityLink"("businessId", "tenantId", "kind", "externalId");

-- CreateIndex
CREATE INDEX "TaxReturnProjection_businessId_status_sourceUpdatedAt_id_idx" ON "TaxReturnProjection"("businessId", "status", "sourceUpdatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TaxReturnProjection_businessId_tenantId_externalId_key" ON "TaxReturnProjection"("businessId", "tenantId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "TaxFinanceImport_invoiceId_key" ON "TaxFinanceImport"("invoiceId");

-- CreateIndex
CREATE INDEX "TaxFinanceImport_businessId_observedAt_idx" ON "TaxFinanceImport"("businessId", "observedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaxFinanceImport_businessId_tenantId_returnId_key" ON "TaxFinanceImport"("businessId", "tenantId", "returnId");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationSyncState_businessId_resource_key" ON "IntegrationSyncState"("businessId", "resource");

-- CreateIndex
CREATE INDEX "IntegrationCommand_businessId_status_nextAttemptAt_idx" ON "IntegrationCommand"("businessId", "status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationCommand_businessId_idempotencyKey_key" ON "IntegrationCommand"("businessId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "IntegrationInbox_businessId_status_idx" ON "IntegrationInbox"("businessId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationInbox_businessId_eventId_key" ON "IntegrationInbox"("businessId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "PortalMemberLink_businessId_tenantId_externalMemberId_key" ON "PortalMemberLink"("businessId", "tenantId", "externalMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "PortalRequest_businessId_type_targetId_memberId_key" ON "PortalRequest"("businessId", "type", "targetId", "memberId");

-- CreateIndex
CREATE UNIQUE INDEX "DashboardPreference_businessId_userId_dashboard_key" ON "DashboardPreference"("businessId", "userId", "dashboard");

-- AddForeignKey
ALTER TABLE "OperationalSettings" ADD CONSTRAINT "OperationalSettings_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapabilityGrant" ADD CONSTRAINT "CapabilityGrant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalEntityLink" ADD CONSTRAINT "ExternalEntityLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxReturnProjection" ADD CONSTRAINT "TaxReturnProjection_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxFinanceImport" ADD CONSTRAINT "TaxFinanceImport_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationSyncState" ADD CONSTRAINT "IntegrationSyncState_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationCommand" ADD CONSTRAINT "IntegrationCommand_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IntegrationInbox" ADD CONSTRAINT "IntegrationInbox_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalMemberLink" ADD CONSTRAINT "PortalMemberLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PortalRequest" ADD CONSTRAINT "PortalRequest_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DashboardPreference" ADD CONSTRAINT "DashboardPreference_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE UNIQUE INDEX "IntegrationCommand_semantic_key" ON "IntegrationCommand"("businessId","tenantId","type","targetId","payloadHash");
