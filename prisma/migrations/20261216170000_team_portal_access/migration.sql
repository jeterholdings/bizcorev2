CREATE TABLE "TeamPortalAccess" (
 "id" TEXT NOT NULL,
 "businessId" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "enabled" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TeamPortalAccess_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TeamPortalAccess_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TeamPortalAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TeamPortalAccess_businessId_userId_key" ON "TeamPortalAccess"("businessId", "userId");
