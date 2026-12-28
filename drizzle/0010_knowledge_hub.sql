CREATE TABLE "note_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_tag_aliases" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tag_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_tag_links" (
	"note_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "note_tag_links_note_id_tag_id_pk" PRIMARY KEY("note_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "note_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "note_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"category_id" uuid,
	"content_md" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_versions" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "category_id" uuid;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "suggested_tags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "note_folders" ADD CONSTRAINT "note_folders_parent_id_note_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."note_folders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_tag_aliases" ADD CONSTRAINT "note_tag_aliases_tag_id_note_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."note_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_tag_links" ADD CONSTRAINT "note_tag_links_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_tag_links" ADD CONSTRAINT "note_tag_links_tag_id_note_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."note_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_templates" ADD CONSTRAINT "note_templates_category_id_note_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."note_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "note_categories_slug_unique" ON "note_categories" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "note_categories_name_unique" ON "note_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "note_folders_sibling_unique" ON "note_folders" USING btree (coalesce("parent_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("name"));--> statement-breakpoint
CREATE INDEX "note_tag_aliases_tag_idx" ON "note_tag_aliases" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "note_tag_links_tag_idx" ON "note_tag_links" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "note_tags_slug_unique" ON "note_tags" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "note_templates_name_unique" ON "note_templates" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_folder_id_note_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."note_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_category_id_note_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."note_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_folder_idx" ON "notes" USING btree ("folder_id");--> statement-breakpoint
CREATE INDEX "notes_category_idx" ON "notes" USING btree ("category_id");--> statement-breakpoint
-- Starting organisation. Editable afterwards; existing notes are not touched.
INSERT INTO "note_categories" ("slug", "name", "sort_order") VALUES
  ('investigacion', 'Investigación', 0),
  ('noticia', 'Noticia', 1),
  ('documentacion', 'Documentación', 2),
  ('idea', 'Idea', 3),
  ('analisis', 'Análisis', 4),
  ('diario', 'Diario', 5),
  ('borrador-de-contenido', 'Borrador de contenido', 6),
  ('informe', 'Informe', 7),
  ('referencia', 'Referencia', 8),
  ('procedimiento', 'Procedimiento', 9)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "note_folders" ("name") VALUES ('Bandeja'), ('Proyectos'), ('Referencia'), ('Diario')
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "note_templates" ("name", "category_id", "content_md")
SELECT seed."name", "note_categories"."id", seed."content_md"
FROM (VALUES
  ('Investigación', 'investigacion', E'# {{titulo}}\n\n## Pregunta\n\n## Hallazgos\n\n## Fuentes\n\n## Conclusiones\n'),
  ('Noticia', 'noticia', E'# {{titulo}}\n\n## Qué ha pasado\n\n## Por qué importa\n\n## Fuentes\n'),
  ('Documentación', 'documentacion', E'# {{titulo}}\n\n## Objetivo\n\n## Detalle\n\n## Referencias\n'),
  ('Idea', 'idea', E'# {{titulo}}\n\n## Idea\n\n## Motivación\n\n## Siguiente paso\n'),
  ('Análisis', 'analisis', E'# {{titulo}}\n\n## Contexto\n\n## Datos\n\n## Análisis\n\n## Conclusiones\n'),
  ('Diario', 'diario', E'# {{titulo}}\n\n## Hecho\n\n## Pendiente\n\n## Notas\n'),
  ('Borrador de contenido', 'borrador-de-contenido', E'# {{titulo}}\n\n## Público y formato\n\n## Esquema\n\n## Borrador\n'),
  ('Informe', 'informe', E'# {{titulo}}\n\n## Resumen\n\n## Resultados\n\n## Recomendaciones\n'),
  ('Referencia', 'referencia', E'# {{titulo}}\n\n## Resumen\n\n## Enlaces\n'),
  ('Procedimiento', 'procedimiento', E'# {{titulo}}\n\n## Requisitos\n\n## Pasos\n\n## Comprobación\n\n## Reversión\n')
) AS seed("name", "slug", "content_md")
JOIN "note_categories" ON "note_categories"."slug" = seed."slug"
ON CONFLICT DO NOTHING;
