ALTER TABLE "Task" ADD COLUMN "requiresReview" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "reviewerId" TEXT;
-- Preserve outstanding and accepted reviews when switching ordinary tasks to direct completion.
UPDATE "Task" AS task SET "requiresReview" = true, "reviewerId" = business."ownerId"
FROM "Business" AS business WHERE task."businessId" = business."id"
AND (task."status" = 'In review' OR task."reviewOutcome" IN ('Awaiting review', 'Changes requested', 'Rejected', 'Accepted'));
