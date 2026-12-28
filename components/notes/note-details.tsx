'use client';

import { Check, Link2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { FilterSelect } from '@/components/notes/filter-select';
import { NoteAccessDialog } from '@/components/notes/note-access-dialog';
import { NoteComments, VersionHistory } from '@/components/notes/note-review';
import { NoteSync } from '@/components/notes/note-sync';
import { Input } from '@/components/ui/input';
import { formatTimestamp } from '@/lib/dates';
import { NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import { slugifyTag } from '@/lib/notes/tags';
import type {
  NoteAccessDTO,
  NoteDetailDTO,
  NoteOrganizationDTO,
  ProjectDTO,
} from '@/lib/types';

const VISIBILITY = { private: 'Privada', shared: 'Compartida', workspace: 'Workspace' };

export type MetadataPatch = {
  folderId?: string | null;
  category?: string | null;
  projectId?: string | null;
  tags?: string[];
  suggestedTags?: string[];
};

/** Everything about the open note that is not its text. */
export function NoteDetails({
  detail,
  organization,
  projects,
  onMetadata,
  onAccessChange,
  onComment,
  onOpenNote,
  onCreateNote,
  onSynced,
}: {
  detail: NoteDetailDTO;
  organization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  onMetadata: (patch: MetadataPatch) => Promise<boolean>;
  onAccessChange: (access: Omit<NoteAccessDTO, 'revision'>) => Promise<boolean>;
  onComment: (body: string) => Promise<boolean>;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
  onSynced: () => void;
}) {
  const { note } = detail;
  const locked = note.status === 'archived' || note.status === 'discarded';
  const names = detail.tags.map((tag) => tag.name);
  const [draft, setDraft] = useState('');

  async function addTag() {
    const name = draft.trim();
    if (!name) return;
    if (await onMetadata({ tags: [...names, name] })) setDraft('');
  }

  const resolveSuggestion = (suggestion: string, accept: boolean) =>
    onMetadata({
      suggestedTags: note.suggestedTags.filter(
        (candidate) => slugifyTag(candidate) !== slugifyTag(suggestion),
      ),
      ...(accept ? { tags: [...names, suggestion] } : {}),
    });

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
      <Section title="Metadatos">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <Row term="Estado">{NOTE_STATUS_LABELS[note.status]}</Row>
          <Row term="Versión">
            v{note.version}
            {note.approvedVersion !== null && ` · aprobada la v${note.approvedVersion}`}
          </Row>
          <Row term="Autor">{note.authorName}</Row>
          {note.originAuthor && <Row term="Origen declarado">{note.originAuthor}</Row>}
          <Row term="Visibilidad">{VISIBILITY[note.visibility]}</Row>
          <Row term="Creada">{formatTimestamp(note.createdAt)}</Row>
          <Row term="Modificada">{formatTimestamp(note.updatedAt)}</Row>
        </dl>
        <div className="flex flex-wrap items-center gap-1">
          <NoteAccessDialog noteId={note.id} onSave={onAccessChange} />
          <VersionHistory noteId={note.id} />
        </div>
      </Section>

      <Section title="Organización">
        <FilterSelect
          label="Carpeta"
          empty="Sin carpeta"
          disabled={locked}
          value={note.folderId}
          options={organization.folders.map((folder) => ({ value: folder.id, label: folder.path }))}
          onChange={(folderId) => void onMetadata({ folderId })}
        />
        <FilterSelect
          label="Categoría"
          empty="Sin categoría"
          disabled={locked}
          value={detail.category?.slug}
          options={organization.categories.map((category) => ({
            value: category.slug,
            label: category.name,
          }))}
          onChange={(category) => void onMetadata({ category })}
        />
        {note.status === 'approved' && (
          <p className="text-[11px] text-amber-600 dark:text-amber-500">
            Cambiar el título, el contenido o la categoría anula la aprobación.
          </p>
        )}
        <FilterSelect
          label="Proyecto"
          empty="Sin proyecto"
          disabled={locked}
          value={note.projectId}
          options={projects.map((project) => ({ value: project.id, label: project.name }))}
          onChange={(projectId) => void onMetadata({ projectId })}
        />
      </Section>

      <Section title="Etiquetas">
        {detail.tags.length === 0 && (
          <p className="text-xs text-muted-foreground">Sin etiquetas.</p>
        )}
        <ul className="flex flex-wrap gap-1">
          {detail.tags.map((tag) => (
            <li key={tag.id} className="flex items-center gap-1 rounded-full border border-border px-2 text-xs">
              {tag.name}
              {!locked && (
                <button
                  type="button"
                  aria-label={`Quitar ${tag.name}`}
                  onClick={() => void onMetadata({ tags: names.filter((name) => name !== tag.name) })}
                >
                  <X className="size-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {!locked && (
          <>
            <Input
              value={draft}
              list="note-tags"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addTag();
              }}
              placeholder="Añadir y pulsar Intro"
              aria-label="Añadir etiqueta"
              className="h-8 text-xs"
            />
            <datalist id="note-tags">
              {organization.tags.map((tag) => (
                <option key={tag.id} value={tag.name} />
              ))}
            </datalist>
          </>
        )}
        {note.suggestedTags.length > 0 && (
          <div className="space-y-1">
            <p className="text-[11px] text-muted-foreground">Sugeridas por un agente</p>
            <ul className="flex flex-wrap gap-1">
              {note.suggestedTags.map((suggestion) => (
                <li
                  key={suggestion}
                  className="flex items-center gap-1 rounded-full border border-dashed border-border px-2 text-xs"
                >
                  {suggestion}
                  {!locked && (
                    <>
                      <button
                        type="button"
                        aria-label={`Aceptar ${suggestion}`}
                        onClick={() => void resolveSuggestion(suggestion, true)}
                      >
                        <Check className="size-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Rechazar ${suggestion}`}
                        onClick={() => void resolveSuggestion(suggestion, false)}
                      >
                        <X className="size-3" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title="Obsidian">
        <NoteSync note={note} onChanged={onSynced} />
      </Section>

      <Section title={`Comentarios (${detail.reviews.length})`}>
        <NoteComments reviews={detail.reviews} onComment={onComment} />
      </Section>

      <Section title="Enlaces">
        {detail.outgoing.length + detail.backlinks.length + detail.related.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Sin enlaces. Escribe [[Otra nota]] para crear uno.
          </p>
        )}
        <Links
          title="Enlaza con"
          links={detail.outgoing.map((link) => ({ label: link.title, id: link.note?.id }))}
          onOpenNote={onOpenNote}
          onCreateNote={onCreateNote}
        />
        <Links
          title="Mencionada en"
          links={detail.backlinks.map((link) => ({ label: link.title, id: link.id }))}
          onOpenNote={onOpenNote}
        />
        <Links
          title="En el mismo proyecto"
          links={detail.related.map((link) => ({ label: link.title, id: link.id }))}
          onOpenNote={onOpenNote}
        />
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </>
  );
}

function Links({
  title,
  links,
  onOpenNote,
  onCreateNote,
}: {
  title: string;
  links: { label: string; id?: string }[];
  onOpenNote: (id: string) => void;
  onCreateNote?: (title: string) => void;
}) {
  if (links.length === 0) return null;

  return (
    <div className="space-y-1">
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Link2 className="size-3" />
        {title}
      </p>
      <ul className="flex flex-wrap gap-1">
        {links.map((link) => (
          <li key={link.id ?? link.label}>
            <button
              type="button"
              onClick={() => (link.id ? onOpenNote(link.id) : onCreateNote?.(link.label))}
              title={link.id ? undefined : 'Crear esta nota'}
              className="rounded-full border border-border px-2 py-0.5 text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.label}
              {!link.id && ' +'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
