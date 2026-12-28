CREATE TABLE "vault_blobs" (
	"file_id" uuid PRIMARY KEY NOT NULL,
	"stamp" text NOT NULL,
	"data_base64" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vault_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vault" text NOT NULL,
	"path" text NOT NULL,
	"kind" text NOT NULL,
	"size" integer DEFAULT 0 NOT NULL,
	"mtime_ms" double precision DEFAULT 0 NOT NULL,
	"ctime_ms" double precision DEFAULT 0 NOT NULL,
	"hash" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"link_targets" text[] DEFAULT '{}' NOT NULL,
	"problem" text,
	"visibility" "note_visibility" DEFAULT 'private' NOT NULL,
	"author_agent_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vault_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"action" text NOT NULL,
	"vault" text NOT NULL,
	"path" text NOT NULL,
	"file_id" uuid,
	"content" text NOT NULL,
	"base_hash" text DEFAULT '' NOT NULL,
	"reason" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"message" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vault_shares" (
	"file_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"can_write" boolean DEFAULT false NOT NULL,
	CONSTRAINT "vault_shares_file_id_agent_id_pk" PRIMARY KEY("file_id","agent_id")
);
--> statement-breakpoint
CREATE TABLE "vault_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"path" text NOT NULL,
	"content" text NOT NULL,
	"hash" text NOT NULL,
	"author" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vault_blobs" ADD CONSTRAINT "vault_blobs_file_id_vault_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."vault_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_files" ADD CONSTRAINT "vault_files_author_agent_id_agents_id_fk" FOREIGN KEY ("author_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_proposals" ADD CONSTRAINT "vault_proposals_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_proposals" ADD CONSTRAINT "vault_proposals_file_id_vault_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."vault_files"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_shares" ADD CONSTRAINT "vault_shares_file_id_vault_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."vault_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_shares" ADD CONSTRAINT "vault_shares_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vault_versions" ADD CONSTRAINT "vault_versions_file_id_vault_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."vault_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vault_files_path_unique" ON "vault_files" USING btree ("vault","path") WHERE "vault_files"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "vault_files_hash_idx" ON "vault_files" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "vault_files_tags_idx" ON "vault_files" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "vault_files_links_idx" ON "vault_files" USING gin ("link_targets");--> statement-breakpoint
CREATE INDEX "vault_files_search_idx" ON "vault_files" USING gin (note_search_vector("title", "content"));--> statement-breakpoint
CREATE INDEX "vault_proposals_status_idx" ON "vault_proposals" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "vault_proposals_agent_idx" ON "vault_proposals" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vault_versions_number_unique" ON "vault_versions" USING btree ("file_id","number");