CREATE TABLE "obsidian_files" (
	"vault" text NOT NULL,
	"path" text NOT NULL,
	"size" integer NOT NULL,
	"mtime_ms" double precision NOT NULL,
	"ctime_ms" double precision NOT NULL,
	"hash" text NOT NULL,
	"note_id" text,
	"invalid_id" boolean DEFAULT false NOT NULL,
	CONSTRAINT "obsidian_files_vault_path_pk" PRIMARY KEY("vault","path")
);
--> statement-breakpoint
CREATE TABLE "obsidian_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"note_id" uuid,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"dedupe_key" text NOT NULL,
	"error" text,
	"requested_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "obsidian_links" (
	"note_id" uuid PRIMARY KEY NOT NULL,
	"vault" text NOT NULL,
	"path" text NOT NULL,
	"synced_version" integer DEFAULT 0 NOT NULL,
	"synced_hash" text DEFAULT '' NOT NULL,
	"synced_at" timestamp with time zone,
	"state" text DEFAULT 'synced' NOT NULL,
	"message" text,
	"external_hash" text,
	"external_content" text
);
--> statement-breakpoint
CREATE TABLE "obsidian_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level" text NOT NULL,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"note_id" uuid,
	"vault" text,
	"path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "obsidian_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"vault" text NOT NULL,
	"directory" text NOT NULL,
	"folder_id" uuid,
	"category_id" uuid,
	"tag_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "obsidian_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"scan_interval_seconds" integer DEFAULT 60 NOT NULL,
	"main_default_dir" text DEFAULT 'AgentDesk' NOT NULL,
	"discarded_default_dir" text DEFAULT '' NOT NULL,
	"worker_seen_at" timestamp with time zone,
	"worker_info" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "obsidian_links" ADD CONSTRAINT "obsidian_links_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obsidian_rules" ADD CONSTRAINT "obsidian_rules_folder_id_note_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."note_folders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obsidian_rules" ADD CONSTRAINT "obsidian_rules_category_id_note_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."note_categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obsidian_rules" ADD CONSTRAINT "obsidian_rules_tag_id_note_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."note_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "obsidian_files_note_idx" ON "obsidian_files" USING btree ("note_id");--> statement-breakpoint
CREATE UNIQUE INDEX "obsidian_jobs_pending_unique" ON "obsidian_jobs" USING btree ("dedupe_key") WHERE "obsidian_jobs"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "obsidian_jobs_queue_idx" ON "obsidian_jobs" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX "obsidian_jobs_note_idx" ON "obsidian_jobs" USING btree ("note_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "obsidian_links_path_unique" ON "obsidian_links" USING btree ("vault",lower("path"));--> statement-breakpoint
CREATE INDEX "obsidian_log_created_idx" ON "obsidian_log" USING btree ("created_at");