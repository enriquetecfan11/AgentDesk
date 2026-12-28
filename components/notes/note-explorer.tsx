'use client';

import {
  Archive,
  ChevronRight,
  Clock,
  Download,
  FilePlus2,
  FileText,
  Folder,
  Inbox,
  LayoutTemplate,
  Loader2,
  Settings2,
  Star,
  Upload,
  User,
  Vault,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import type { Filters } from '@/components/notes/note-filters';
import { Section } from '@/components/notes/section';
import { StatusDot } from '@/components/notes/status-dot';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useStored } from '@/hooks/use-stored';
import { NOTE_STATUSES, NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import type { NoteFolderDTO, NoteOrganizationDTO, NoteOverviewDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export function NewNoteMenu({
  organization,
  onCreate,
  children,
}: {
  organization: NoteOrganizationDTO;
  onCreate: (templateId?: string) => void;
  /** The trigger button. */
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onCreate()} className="gap-2">
          <FilePlus2 className="size-4" />
          Nota en blanco
        </DropdownMenuItem>
        {organization.templates.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Desde plantilla
            </DropdownMenuLabel>
            {organization.templates.map((template) => (
              <DropdownMenuItem
                key={template.id}
                onSelect={() => onCreate(template.id)}
                className="gap-2"
              >
                <LayoutTemplate className="size-4" />
                <span className="truncate">{template.name}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The contextual navigation of Notas. */
export function NoteExplorer({
  filters,
  overview,
  organization,
  exporting,
  onSelect,
  onCreate,
  onOrganize,
  onImport,
  onExport,
}: {
  filters: Filters;
  overview: NoteOverviewDTO;
  organization: NoteOrganizationDTO;
  exporting: boolean;
  /** Replaces the whole selection. */
  onSelect: (filters: Filters) => void;
  onCreate: (templateId?: string) => void;
  onOrganize: () => void;
  onImport: () => void;
  onExport: () => void;
}) {
  const { counts } = overview;
  const inbox = (counts.pending_review ?? 0) + (counts.in_review ?? 0);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const none = Object.values(filters).every((value) => !value);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-2">
        <NewNoteMenu organization={organization} onCreate={onCreate}>
          <Button size="sm" className="h-8 w-full gap-1.5 text-xs">
            <FilePlus2 className="size-4" />
            Nueva nota
          </Button>
        </NewNoteMenu>
      </div>

      <nav aria-label="Explorador de notas" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-3">
        <ul className="space-y-px">
          <Entry
            icon={Inbox}
            label="Bandeja de revisión"
            count={inbox}
            highlight={inbox > 0}
            active={filters.view === 'review'}
            onClick={() => onSelect({ view: 'review' })}
          />
          <Entry icon={FileText} label="Todas las notas" count={total} active={none} onClick={() => onSelect({})} />
          <Entry
            icon={User}
            label="Mis notas"
            count={overview.mine}
            active={filters.collection === 'mine'}
            onClick={() => onSelect({ collection: 'mine' })}
          />
          <Entry
            icon={Clock}
            label="Recientes"
            title="Modificadas en los últimos 7 días"
            count={overview.recent}
            active={filters.collection === 'recent'}
            onClick={() => onSelect({ collection: 'recent' })}
          />
          <Entry
            icon={Star}
            label="Favoritas"
            count={overview.favorites.length}
            active={filters.collection === 'favorite'}
            onClick={() => onSelect({ collection: 'favorite' })}
          />
        </ul>

        <Section id="explorer-status" title="Estados">
          <ul className="space-y-px">
            {NOTE_STATUSES.map((status) => (
              <Entry
                key={status}
                marker={<StatusDot status={status} />}
                label={NOTE_STATUS_LABELS[status]}
                count={counts[status] ?? 0}
                active={filters.view === status}
                onClick={() => onSelect({ view: status })}
              />
            ))}
          </ul>
        </Section>

        <Section id="explorer-folders" title="Carpetas">
          {organization.folders.length === 0 ? (
            <Hint>Sin carpetas todavía.</Hint>
          ) : (
            <FolderTree
              folders={organization.folders}
              selected={filters.folderId}
              onSelect={(folderId) => onSelect({ folderId })}
            />
          )}
        </Section>

        <Section id="explorer-categories" title="Categorías" defaultOpen={false}>
          {organization.categories.length === 0 && <Hint>Sin categorías.</Hint>}
          <ul className="space-y-px">
            {organization.categories.map((category) => (
              <Entry
                key={category.id}
                icon={Archive}
                label={category.name}
                active={filters.category === category.slug}
                onClick={() => onSelect({ category: category.slug })}
              />
            ))}
          </ul>
        </Section>

        <Section id="explorer-tags" title="Etiquetas" defaultOpen={false}>
          {organization.tags.length === 0 && <Hint>Sin etiquetas.</Hint>}
          <ul className="flex flex-wrap gap-1">
            {organization.tags.map((tag) => (
              <li key={tag.id}>
                <button
                  type="button"
                  aria-pressed={filters.tag === tag.name}
                  onClick={() => onSelect({ tag: tag.name })}
                  className={cn(
                    'rounded-full border border-border px-2 py-0.5 text-xs transition-colors hover:bg-muted',
                    filters.tag === tag.name && 'border-accent bg-accent-muted',
                  )}
                >
                  #{tag.name}
                </button>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="explorer-templates" title="Plantillas" defaultOpen={false}>
          {organization.templates.length === 0 && <Hint>Sin plantillas.</Hint>}
          <ul className="space-y-px">
            {organization.templates.map((template) => (
              <Entry
                key={template.id}
                icon={LayoutTemplate}
                label={template.name}
                title={`Crear una nota desde «${template.name}»`}
                onClick={() => onCreate(template.id)}
              />
            ))}
          </ul>
        </Section>

        {/* Room for browsing the vaults; nothing here works yet, and it says so. */}
        <Section id="explorer-vaults" title="Vaults" defaultOpen={false}>
          <ul className="space-y-px">
            {['Vault principal', 'Vault descartes'].map((name) => (
              <li
                key={name}
                aria-disabled="true"
                className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground opacity-60"
              >
                <Vault className="size-3.5" aria-hidden />
                <span className="flex-1">{name}</span>
                <span className="text-[10px]">Próximamente</span>
              </li>
            ))}
          </ul>
          <Hint>
            Explorar los vaults aún no está disponible. La sincronización se configura en{' '}
            <Link href="/settings" className="underline">
              Ajustes
            </Link>
            .
          </Hint>
        </Section>
      </nav>

      <div className="flex flex-wrap gap-0.5 border-t border-border p-1.5">
        <FooterButton icon={Settings2} label="Organizar" onClick={onOrganize} />
        <FooterButton icon={Upload} label="Importar" title="Importar vault" onClick={onImport} />
        <FooterButton
          icon={exporting ? Loader2 : Download}
          label="Exportar"
          title="Exportar vault"
          disabled={exporting}
          onClick={onExport}
        />
      </div>
    </div>
  );
}

function FooterButton({
  icon: Icon,
  label,
  title,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  title?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
      title={title ?? label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className={cn('size-3.5', Icon === Loader2 && 'animate-spin')} />
      {label}
    </Button>
  );
}

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="px-1 text-[11px] text-muted-foreground">{children}</p>
);

const ROW =
  'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-muted/60';

function Entry({
  icon: Icon,
  marker,
  label,
  title,
  count,
  highlight,
  active,
  onClick,
}: {
  icon?: LucideIcon;
  marker?: ReactNode;
  label: string;
  title?: string;
  count?: number;
  highlight?: boolean;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        title={title}
        aria-current={active ? 'true' : undefined}
        onClick={onClick}
        className={cn(ROW, active && 'bg-muted font-medium')}
      >
        {Icon ? <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : marker}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined && (
          <span
            className={cn(
              'tabular-nums text-[11px] text-muted-foreground',
              highlight && 'rounded-full bg-accent px-1.5 text-accent-foreground',
            )}
          >
            {count}
          </span>
        )}
      </button>
    </li>
  );
}

function FolderTree({
  folders,
  selected,
  onSelect,
}: {
  folders: NoteFolderDTO[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const [closed, setClosed] = useStored<string[]>('agentdesk:notes:closed-folders', []);

  const branch = (parentId: string | null, depth: number): ReactNode => (
    <ul className="space-y-px">
      {folders
        .filter((folder) => folder.parentId === parentId)
        .map((folder) => {
          const parent = folders.some((other) => other.parentId === folder.id);
          const open = !closed.includes(folder.id);

          return (
            <li key={folder.id}>
              <div className="flex items-center" style={{ paddingLeft: depth * 12 }}>
                {parent ? (
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={`${open ? 'Plegar' : 'Desplegar'} ${folder.name}`}
                    onClick={() =>
                      setClosed(
                        open ? [...closed, folder.id] : closed.filter((id) => id !== folder.id),
                      )
                    }
                    className="grid size-5 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted"
                  >
                    <ChevronRight
                      className={cn('size-3 transition-transform', open && 'rotate-90')}
                    />
                  </button>
                ) : (
                  <span className="size-5 shrink-0" />
                )}
                <button
                  type="button"
                  aria-current={selected === folder.id ? 'true' : undefined}
                  onClick={() => onSelect(folder.id)}
                  className={cn(ROW, 'px-1', selected === folder.id && 'bg-muted font-medium')}
                >
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{folder.name}</span>
                </button>
              </div>
              {parent && open && branch(folder.id, depth + 1)}
            </li>
          );
        })}
    </ul>
  );

  return <>{branch(null, 0)}</>;
}
