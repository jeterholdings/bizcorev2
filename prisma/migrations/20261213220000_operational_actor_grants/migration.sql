ALTER TABLE "AtdConnection" ADD COLUMN "protocolVersion" INTEGER NOT NULL DEFAULT 1;
CREATE TABLE "AtdActorGrant" (
 "id" TEXT PRIMARY KEY NOT NULL,"businessId" TEXT NOT NULL,"userId" TEXT NOT NULL,
 "connectionRevision" INTEGER NOT NULL,"actorMappingId" TEXT NOT NULL,"sourceMembershipId" TEXT NOT NULL,
 "sealedToken" TEXT NOT NULL,"scopes" TEXT[] NOT NULL,"revision" INTEGER NOT NULL DEFAULT 1,
 "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AtdActorGrant_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "AtdActorGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AtdActorGrant_businessId_userId_key" ON "AtdActorGrant"("businessId","userId");
CREATE INDEX "AtdActorGrant_businessId_actorMappingId_idx" ON "AtdActorGrant"("businessId","actorMappingId");
