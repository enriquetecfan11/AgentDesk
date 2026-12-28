'use client';

import {
  Check,
  FolderSync,
  History,
  Link2,
  MessageSquare,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import { FilterSelect } from '@/components/notes/filter-select';
import { NoteAccessDialog } from '@/components/notes/note-access-dialog';
import { NoteActions, NoteComments, VersionHistory } from '@/components/notes/note-review';
import { NoteSync } from '@/components/notes/note-sync';
import { Section } from '@/components/notes/section';
import { StatusDot } from '@/components/notes/status-dot';
import { Input } from '@/components/ui/input';
import { useStored } from '@/hooks/use-stored';
import { formatTimestamp } from '@/lib/dates';
import { NOTE_STATUS_LABELS, type NoteAction } from '@/lib/notes/lifecycle';
import { slugifyTag } from '@/lib/notes/tags';
import { SYNC_STATUS_LABELS, type SyncStatus } from '@/lib/obsidian/types';
import type {
  NoteAccessDTO,
  NoteDetailDTO,
  NoteOrganizationDTO,
  ProjectDTO,
} from '@/lib/types';
import { cn } from '@/lib/utils';

const VISIBILITY = { private: 'Privada', shared: 'Compartida', workspace: 'Workspace' };

export type MetadataPatch = {
  folderId?: string | null;
  category?: string | null;
  projectId?: string | null;
  tags?: string[];
  suggestedTags?: string[];
};

type Tab = 'properties' | 'links' | 'history' | 'review' | 'obsidian';

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'properties', label: 'Propiedades', icon: SlidersHorizontal },
  { id: 'links', label: 'Enlaces', icon: Link2 },
  { id: 'history', label: 'Historial', icon: History },
  { id: 'review', label: 'Revisión', icon: MessageSquare },
  { id: 'obsidian', label: 'Obsidian', icon: FolderSync },
];

/** Everything about the open note that is not its text. */
export function NoteDetails({
  detail,
  organization,
  projects,
  dirty,
  syncStatus,
  onMetadata,
  onAccessChange,
  onTransition,
  onComment,
  onOpenNote,
  onCreateNote,
  onSynced,
}: {
  detail: NoteDetailDTO;
  organization: NoteOrganizationDTO;
  projects: ProjectDTO[];
  /** The editor holds unsaved text: decisions wait for it. */
  dirty: boolean;
  syncStatus?: SyncStatus;
  onMetadata: (patch: MetadataPatch) => Promise<boolean>;
  onAccessChange: (access: Omit<NoteAccessDTO, 'revision'>) => Promise<boolean>;
  onTransition: (action: NoteAction, comment: string) => Promise<boolean>;
  onComment: (body: string) => Promise<boolean>;
  onOpenNote: (id: string) => void;
  onCreateNote: (title: string) => void;
  onSynced: () => void;
}) {
  const [tab, setTab] = useStored<Tab>('agentdesk:notes:details-tab', 'properties');
  const { note } = detail;
  const current = TABS.find((candidate) => candidate.id === tab) ?? TABS[0];
  const marks: Partial<Record<Tab, number>> = {
    links: detail.backlinks.length,
    review: detail.reviews.length,
  };
  const syncProblem =
    syncStatus === 'conflict' ||
    syncStatus === 'error' ||
    syncStatus === 'missing' ||
    syncStatus === 'duplicate';

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = TABS.indexOf(current);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    setTab(next.id);
    event.currentTarget.querySelector<HTMLButtonElement>(`#note-tab-${next.id}`)?.focus();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        role="tablist"
        aria-label="Detalles de la nota"
        onKeyDown={move}
        className="flex shrink-0 gap-0.5 border-b border-border px-2 pb-1"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`note-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={item.id === current.id}
            aria-controls={`note-panel-${item.id}`}
            tabIndex={item.id === current.id ? 0 : -1}
            title={item.label}
            aria-label={item.label}
            onClick={() => setTab(item.id)}
            className={cn(
              'relative flex h-8 flex-1 items-center justify-center gap-1 rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground',
              item.id === current.id && 'bg-muted text-foreground',
            )}
          >
            <item.icon className="size-3.5" aria-hidden />
            {marks[item.id] ? (
              <span className="text-[10px] tabular-nums">{marks[item.id]}</span>
            ) : null}
            {item.id === 'obsidian' && syncProblem && (
              <span className="absolute right-1 top-1 size-1.5 rounded-full bg-destructive">
                <span className="sr-only">{SYNC_STATUS_LABELS[syncStatus!]}</span>
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <h2 className="px-1 pb-2 text-xs font-semibold">{current.label}</h2>

        {current.id === 'properties' && (
          <TabPanel id="properties">
            <Properties
              detail={detail}
              organization={organization}
              projects={projects}
              onMetadata={onMetadata}
              onAccessChange={onAccessChange}
            />
          </TabPanel>
        )}
        {current.id === 'links' && (
          <TabPanel id="links">
            <NoteRelations detail={detail} onOpenNote={onOpenNote} onCreateNote={onCreateNote} />
          </TabPanel>
        )}
        {current.id === 'history' && (
          <TabPanel id="history">
            <VersionHistory key={note.id} noteId={note.id} revision={note.revision} />
          </TabPanel>
        )}
        {current.id === 'review' && (
          <TabPanel id="review">
            <p className="flex items-center gap-1.5 text-xs">
              <StatusDot status={note.status} />
              {NOTE_STATUS_LABELS[note.status]} · v{note.version}
              {note.approvedVersion !== null && ` · aprobada la v${note.approvedVersion}`}
            </p>
            <div className="flex flex-wrap items-center gap-1">
              <NoteActions status={note.status} disabled={dirty} onTransition={onTransition} />
            </div>
            {dirty && (
              <p className="text-[11px] text-muted-foreground">
                Las decisiones se toman sobre el texto guardado.
              </p>
            )}
            <NoteComments reviews={detail.reviews} onComment={onComment} />
          </TabPanel>
        )}
        {/* Stays mounted: it follows a queued sync job while another tab is shown. */}
        <div
          role="tabpanel"
          id="note-panel-obsidian"
          aria-labelledby="note-tab-obsidian"
          hidden={current.id !== 'obsidian'}
          className="px-1"
        >
          <NoteSync note={note} onChanged={onSynced} />
        </div>
      </div>
    </div>
  );
}

function TabPanel({ id, children }: { id: Tab; children: ReactNode }) {
  return (
    <div
      role="tabpanel"
      id={`note-panel-${id}`}
      aria-labelledby={`note-tab-${id}`}
      className="space-y-2 px-1 animate-in fade-in-0"
    >
      {children}
    </div>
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
          <p className="text-[11px] text-[hsl(var(--warning))]">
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
              list="note-tag-names"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void addTag();
              }}
              placeholder="Añadir y pulsar Intro"
              aria-label="Añadir etiqueta"
              className="h-8 text-xs"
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

      <Section id="note-visibility" title="Visibilidad">
        <p className="text-xs">{VISIBILITY[note.visibility]}</p>
        <NoteAccessDialog noteId={note.id} onSave={onAccessChange} />
      </Section>

      <Section id="note-technical" title="Detalles técnicos" defaultOpen={false}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <Row term="ID">
            <span className="select-all break-all font-mono text-[11px]">{note.id}</span>
          </Row>
          <Row term="Revisión">{note.revision}</Row>
          <Row term="Creada en">{note.source === 'obsidian' ? 'Obsidian' : 'AgentDesk'}</Row>
          {note.taskId && (
            <Row term="Tarea">
              <span className="select-all break-all font-mono text-[11px]">{note.taskId}</span>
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
