ALTER TABLE "Business" ADD COLUMN "industryKey" TEXT NOT NULL DEFAULT 'general', ADD COLUMN "industryConfigVersion" INTEGER NOT NULL DEFAULT 1;
UPDATE "Business" SET "industryKey" = 'tax' WHERE lower(trim("industry")) IN ('tax', 'tax services', 'tax preparation', 'tax professionals', 'tax practice');
CREATE TABLE "Lead" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "contactId" TEXT NOT NULL,
  "stage" TEXT NOT NULL DEFAULT 'New',
  "outcome" TEXT NOT NULL DEFAULT '',
  "convertedAt" TIMESTAMP(3),
  "convertedById" TEXT,
  "serviceCaseId" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Lead_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Lead_stage_check" CHECK ("stage" IN ('New','Contacted','Qualified','Lost','Converted'))
);
CREATE UNIQUE INDEX "Lead_contactId_key" ON "Lead"("contactId");
CREATE UNIQUE INDEX "Lead_serviceCaseId_key" ON "Lead"("serviceCaseId");
CREATE INDEX "Lead_stage_updatedAt_idx" ON "Lead"("stage","updatedAt");
-- Preserve the known lifecycle. No inferred service cases, dates, or activities.
INSERT INTO "Lead" ("id","contactId","stage","createdAt","updatedAt")
SELECT 'lead_' || "id", "id", CASE WHEN "stage" = 'Closed' THEN 'Lost' ELSE 'New' END, "createdAt", "updatedAt"
FROM "Contact" WHERE "stage" IN ('Lead','Closed');
