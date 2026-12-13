-- Keep earlier pending handoffs isolated until their source identities are reviewed.
ALTER TABLE "IntegrationInbox" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'legacy-unverified';
ALTER TABLE "PortalRequest" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'legacy-unverified';
ALTER TABLE "IntegrationInbox" ALTER COLUMN "tenantId" DROP DEFAULT;
ALTER TABLE "PortalRequest" ALTER COLUMN "tenantId" DROP DEFAULT;
DROP INDEX "IntegrationInbox_businessId_eventId_key";
CREATE UNIQUE INDEX "IntegrationInbox_businessId_tenantId_eventId_key" ON "IntegrationInbox"("businessId","tenantId","eventId");
DROP INDEX "PortalRequest_businessId_type_targetId_memberId_key";
CREATE UNIQUE INDEX "PortalRequest_businessId_tenantId_type_targetId_memberId_key" ON "PortalRequest"("businessId","tenantId","type","targetId","memberId");
