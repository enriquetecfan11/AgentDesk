-- P0-03: delegations agents created on their own, still open, now wait for a
-- person. They show the approve button on the agent's page.
UPDATE "delegations" SET "requires_approval" = true, "updated_at" = now()
WHERE "from_type" = 'agent'
  AND "approved_at" IS NULL
  AND "status" IN ('pending', 'accepted', 'in_progress');
