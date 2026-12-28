CREATE TYPE "public"."note_review_kind" AS ENUM('comment', 'changes_requested', 'approval');--> statement-breakpoint
CREATE TYPE "public"."note_status" AS ENUM('draft', 'pending_review', 'in_review', 'changes_requested', 'approved', 'archived', 'discarded');--> statement-breakpoint
CREATE TABLE "note_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_id" uuid NOT NULL,
	"kind" "note_review_kind" NOT NULL,
	"version" integer NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"user_id" uuid,
	"user_name" text NOT NULL,
	"invalidated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"note_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"content_md" text NOT NULL,
	"author_type" "actor_type" NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"origin_author" text,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "status" "note_status" DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "approved_version" integer;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "origin_author" text;--> statement-breakpoint
ALTER TABLE "note_reviews" ADD CONSTRAINT "note_reviews_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_reviews" ADD CONSTRAINT "note_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_versions" ADD CONSTRAINT "note_versions_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "note_reviews_note_idx" ON "note_reviews" USING btree ("note_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "note_versions_note_version_unique" ON "note_versions" USING btree ("note_id","version");
--> statement-breakpoint
-- Existing notes stay as the column defaults left them: draft, revision 1,
-- version 1, approved by nobody. Their current content becomes that version,
-- under the author already recorded on the note.
INSERT INTO "note_versions"
  ("note_id", "version", "title", "content_md", "author_type", "author_id", "author_name", "reason", "created_at")
SELECT "id", 1, "title", "content_md", "author_type", "author_id", "author_name",
  'Contenido anterior al historial de versiones', "updated_at"
FROM "notes";
