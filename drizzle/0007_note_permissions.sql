CREATE TYPE "public"."note_visibility" AS ENUM('private', 'shared', 'workspace');--> statement-breakpoint
CREATE TABLE "note_shares" (
	"note_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"can_write" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "note_shares_note_id_agent_id_pk" PRIMARY KEY("note_id","agent_id")
);
--> statement-breakpoint
ALTER TABLE "agents" ALTER COLUMN "direct_access" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "note_permissions" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "visibility" "note_visibility" DEFAULT 'private' NOT NULL;--> statement-breakpoint
ALTER TABLE "note_shares" ADD CONSTRAINT "note_shares_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_shares" ADD CONSTRAINT "note_shares_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_shares_agent_idx" ON "note_shares" USING btree ("agent_id");
--> statement-breakpoint
-- Phase 2 data. Existing notes stay as the column default left them: private.
--
-- Note permissions for the phase 1 roster; every other agent keeps none.
UPDATE "agents" SET "note_permissions" = ARRAY[
  'notes:read:own', 'notes:read:shared', 'notes:read:all', 'notes:create',
  'notes:update:own', 'notes:update:shared', 'notes:submit', 'notes:history'
], "updated_at" = now()
WHERE lower("name") IN ('mara', 'arvis', 'atlas', 'max');--> statement-breakpoint
UPDATE "agents" SET "note_permissions" = ARRAY['notes:read:shared'], "updated_at" = now()
WHERE lower("name") = 'pixel';--> statement-breakpoint
-- Nobody else has direct access. It is never switched on here.
UPDATE "agents" SET "direct_access" = false, "updated_at" = now()
WHERE lower("name") NOT IN ('mara', 'arvis', 'atlas', 'pixel', 'max') AND "direct_access";--> statement-breakpoint
-- Existing tokens: translate the two old note scopes (write implied read), spell
-- out "*", and drop whatever the agent is not permitted. Nothing gains access.
UPDATE "api_tokens" SET "scopes" = ARRAY(
  SELECT DISTINCT "new"."scope"
  FROM unnest("api_tokens"."scopes") AS "old"("scope"),
  unnest(CASE "old"."scope"
    WHEN '*' THEN ARRAY[
      'tasks:read', 'tasks:write', 'projects:read', 'projects:write', 'delegations:read',
      'delegations:write', 'runs:read', 'runs:write', 'activity:read'
    ] || "agents"."note_permissions"
    WHEN 'notes:read' THEN ARRAY['notes:read:own', 'notes:read:shared', 'notes:read:all']
    WHEN 'notes:write' THEN ARRAY[
      'notes:read:own', 'notes:read:shared', 'notes:read:all',
      'notes:create', 'notes:update:own', 'notes:update:shared'
    ]
    ELSE ARRAY["old"."scope"]
  END) AS "new"("scope")
  WHERE "new"."scope" NOT LIKE 'notes:%' OR "new"."scope" = ANY("agents"."note_permissions")
)
FROM "agents"
WHERE "agents"."id" = "api_tokens"."agent_id";
