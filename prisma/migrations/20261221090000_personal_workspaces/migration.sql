ALTER TABLE "Task" ADD COLUMN "integrationRequestHash" TEXT NOT NULL DEFAULT '';
CREATE TABLE "WorkspacePreference" ("id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE, "config" JSONB NOT NULL DEFAULT '{}', "version" INTEGER NOT NULL DEFAULT 1, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE UNIQUE INDEX "WorkspacePreference_businessId_userId_key" ON "WorkspacePreference"("businessId", "userId");
CREATE TABLE "ZohoMailConnection" ("id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE, "accountId" TEXT NOT NULL, "email" TEXT NOT NULL, "sealedTokens" TEXT NOT NULL, "region" TEXT NOT NULL DEFAULT 'us', "expiresAt" TIMESTAMP(3) NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE UNIQUE INDEX "ZohoMailConnection_businessId_userId_key" ON "ZohoMailConnection"("businessId", "userId");
CREATE TABLE "TaskApiKey" ("id" TEXT NOT NULL PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE, "label" TEXT NOT NULL, "tokenHash" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "lastUsedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "TaskApiKey_tokenHash_key" ON "TaskApiKey"("tokenHash");
CREATE INDEX "TaskApiKey_businessId_userId_idx" ON "TaskApiKey"("businessId", "userId");
