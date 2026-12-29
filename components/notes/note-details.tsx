'use client';

import { Check, History, Link2, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { EmptyState } from '@/components/shared/states';
import { CommentBox } from '@/components/notes/comment-box';
import { FilterSelect } from '@/components/notes/filter-select';
import { NoteAccessDialog } from '@/components/notes/note-access-dialog';
import { NoteSync } from '@/components/notes/note-sync';
import { NoteTimeline } from '@/components/notes/note-timeline';
import { Section } from '@/components/notes/section';
import { SideTabs } from '@/components/notes/side-tabs';
import type { NoteSyncController } from '@/components/notes/use-note-sync';
import { Input } from '@/components/ui/input';
import { formatTimestamp } from '@/lib/dates';
import { NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import { slugifyTag } from '@/lib/notes/tags';
import { SYNC_STATUS_LABELS } from '@/lib/obsidian/types';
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
  controller,
  onMetadata,
  onAccessChange,
  onComment,
  onOpenNote,
  onCreateNote,
}: {
  detail: NoteDetailDTO;
  organization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  controller: NoteSyncController;
  onMetadata: (patch: MetadataPatch) => Promise<boolean>;
  onAccessChange: (access: Omit<NoteAccessDTO, 'revision'>) => Promise<boolean>;
  onComment: (body: string) => Promise<boolean>;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
}) {
  const status = controller.sync?.status;
  const syncProblem =
    status === 'conflict' || status === 'error' || status === 'missing' || status === 'duplicate';

  return (
    <SideTabs
      label="Detalles de la nota"
      tabs={[
        {
          id: 'properties',
          label: 'Propiedades',
          icon: SlidersHorizontal,
          mark: syncProblem ? (
            <TriangleAlert
              className="size-3 shrink-0 text-destructive"
              aria-label={SYNC_STATUS_LABELS[status]}
            />
          ) : undefined,
          content: (
            <>
              <Properties
                detail={detail}
                organization={organization}
                projects={projects}
                onMetadata={onMetadata}
                onAccessChange={onAccessChange}
              />
              <Section id="note-obsidian" title="Obsidian">
                <NoteSync controller={controller} />
              </Section>
            </>
          ),
        },
        {
          id: 'activity',
          label: 'Actividad',
          icon: History,
          content: (
            <>
              <CommentBox key={detail.note.id} onComment={onComment} />
              <NoteTimeline key={`timeline-${detail.note.id}`} detail={detail} sync={controller.sync} />
            </>
          ),
        },
        {
          id: 'links',
          label: 'Enlaces',
          icon: Link2,
          mark: detail.backlinks.length ? (
            <span className="text-3xs tabular-nums">{detail.backlinks.length}</span>
          ) : undefined,
          content: (
            <NoteRelations detail={detail} onOpenNote={onOpenNote} onCreateNote={onCreateNote} />
          ),
        },
      ]}
    />
  );
}

function Properties({
  detail,
  organization,
  projects,
  onMetadata,
  onAccessChange,
}: {
  detail: NoteDetailDTO;
  organization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  onMetadata: (patch: MetadataPatch) => Promise<boolean>;
  onAccessChange: (access: Omit<NoteAccessDTO, 'revision'>) => Promise<boolean>;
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
    <>
      <Section id="note-metadata" title="Metadatos y autoría">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <Row term="Estado">{NOTE_STATUS_LABELS[note.status]}</Row>
          <Row term="Versión">v{note.version}</Row>
          <Row term="Autor">{note.authorName}</Row>
          {note.originAuthor && <Row term="Origen declarado">{note.originAuthor}</Row>}
          <Row term="Creada">{formatTimestamp(note.createdAt)}</Row>
          <Row term="Modificada">{formatTimestamp(note.updatedAt)}</Row>
        </dl>
      </Section>

      <Section id="note-organization" title="Organización">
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
          <p className="text-2xs text-[hsl(var(--warning))]">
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

      <Section id="note-tags" title="Etiquetas">
        {detail.tags.length === 0 && (
          <EmptyState variant="inline" title="Sin etiquetas." />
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
              list="note-tag-names"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addTag();
              }}
              placeholder="Añadir y pulsar Intro"
              aria-label="Añadir etiqueta"
              className="h-control text-xs"
            />
            <datalist id="note-tag-names">
              {organization.tags.map((tag) => (
                <option key={tag.id} value={tag.name} />
              ))}
            </datalist>
          </>
        )}
        {note.suggestedTags.length > 0 && (
          <div className="space-y-1">
            <p className="text-2xs text-muted-foreground">Sugeridas por un agente</p>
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

      <Section id="note-visibility" title="Visibilidad">
        <p className="text-xs">{VISIBILITY[note.visibility]}</p>
        <NoteAccessDialog noteId={note.id} onSave={onAccessChange} />
      </Section>

      <Section id="note-technical" title="Detalles técnicos" defaultOpen={false}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <Row term="ID">
            <span className="select-all break-all font-mono text-2xs">{note.id}</span>
          </Row>
          <Row term="Revisión">{note.revision}</Row>
          <Row term="Creada en">{note.source === 'obsidian' ? 'Obsidian' : 'AgentDesk'}</Row>
          {note.taskId && (
            <Row term="Tarea">
              <span className="select-all break-all font-mono text-2xs">{note.taskId}</span>
            </Row>
          )}
        </dl>
      </Section>
    </>
  );
}

function NoteRelations({
  detail,
  onOpenNote,
  onCreateNote,
}: {
  detail: NoteDetailDTO;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
}) {
  return (
    <>
      {detail.outgoing.length + detail.backlinks.length + detail.related.length === 0 && (
        <EmptyState variant="inline" title="Sin enlaces. Escribe [[Otra nota]] para crear uno." />
      )}
      <Links
        title="Enlaza con"
        links={detail.outgoing.map((link) => ({ label: link.title, id: link.note?.id }))}
        onOpenNote={onOpenNote}
        onCreateNote={onCreateNote}
      />
      <Links
        title="Mencionada en (backlinks)"
        links={detail.backlinks.map((link) => ({ label: link.title, id: link.id }))}
        onOpenNote={onOpenNote}
      />
      <Links
        title="En el mismo proyecto"
        links={detail.related.map((link) => ({ label: link.title, id: link.id }))}
        onOpenNote={onOpenNote}
      />
    </>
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
      <p className="flex items-center gap-1 text-2xs text-muted-foreground">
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
