CREATE TABLE "agent_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "platform" text;--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "direct_access" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_groups_name_unique" ON "agent_groups" USING btree ("name");--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_group_id_agent_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."agent_groups"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- Phase 1 of Agent Management: register the groups and agents. No tokens.
INSERT INTO "agent_groups" ("name", "sort_order")
VALUES ('Homelab', 0), ('Grok Bot', 1), ('Muse', 2);--> statement-breakpoint
-- An agent that already exists under one of these names keeps its identity
-- (id, tokens, history) and is only placed; the others are created.
WITH roster ("name", "group_name", "platform", "direct_access") AS (
  VALUES
    ('Mara', 'Homelab', 'Mara OS', true),
    ('Arvis', 'Grok Bot', 'GrokBot', true),
    ('Atlas', 'Grok Bot', 'GrokBot', true),
    ('Pixel', 'Grok Bot', 'GrokBot', true),
    ('Nexo', 'Grok Bot', 'GrokBot', false),
    ('Link', 'Grok Bot', 'GrokBot', false),
    ('Darío', 'Grok Bot', 'GrokBot', false),
    ('Warren', 'Grok Bot', 'GrokBot', false),
    ('Notis', 'Grok Bot', 'GrokBot', false),
    ('Max', 'Muse', 'Meta Muse', true)
),
placed AS (
  UPDATE "agents" SET
    "group_id" = "agent_groups"."id",
    "platform" = roster."platform",
    "direct_access" = roster."direct_access",
    "updated_at" = now()
  FROM roster
  JOIN "agent_groups" ON "agent_groups"."name" = roster."group_name"
  WHERE lower("agents"."name") = lower(roster."name")
  RETURNING lower("agents"."name") AS "name"
)
INSERT INTO "agents" ("name", "group_id", "platform", "direct_access")
SELECT roster."name", "agent_groups"."id", roster."platform", roster."direct_access"
FROM roster
JOIN "agent_groups" ON "agent_groups"."name" = roster."group_name"
WHERE lower(roster."name") NOT IN (SELECT "name" FROM placed);
