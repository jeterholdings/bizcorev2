CREATE TABLE "EvidenceContent" (
  "attachmentId" TEXT NOT NULL,
  "bytes" BYTEA NOT NULL,
  CONSTRAINT "EvidenceContent_pkey" PRIMARY KEY ("attachmentId")
);
ALTER TABLE "EvidenceContent" ADD CONSTRAINT "EvidenceContent_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
