-- Accent folding without the unaccent extension, which may need privileges.
CREATE OR REPLACE FUNCTION public.note_fold(value text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT translate(lower(value), 'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ', 'aaaaaeeeeiiiiooooouuuuncaaaaaeeeeiiiiooooouuuunc')
$$;--> statement-breakpoint
-- Stemmed Spanish words for matching by meaning, plain words for prefixes and
-- for other languages. Titles weigh more than bodies.
CREATE OR REPLACE FUNCTION public.note_search_vector(title text, content text) RETURNS tsvector
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT setweight(to_tsvector('pg_catalog.spanish', public.note_fold(coalesce(title, ''))), 'A')
      || setweight(to_tsvector('pg_catalog.simple', public.note_fold(coalesce(title, ''))), 'A')
      || setweight(to_tsvector('pg_catalog.spanish', public.note_fold(coalesce(content, ''))), 'B')
      || setweight(to_tsvector('pg_catalog.simple', public.note_fold(coalesce(content, ''))), 'B')
$$;--> statement-breakpoint
CREATE INDEX "notes_search_idx" ON "notes" USING gin (note_search_vector("title", "content_md"));
