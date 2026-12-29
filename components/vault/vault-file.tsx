'use client';

import {
  Download,
  FolderInput,
  History,
  Link2,
  Loader2,
  MoreHorizontal,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/states';
import { AsidePanel, AsideToggle, ExplorerButton } from '@/components/notes/knowledge-layout';
import { MarkdownView } from '@/components/notes/markdown-view';
import { Section } from '@/components/notes/section';
import { SideTabs } from '@/components/notes/side-tabs';
import { runOperation } from '@/components/vault/operations';
import { VaultTimeline } from '@/components/vault/vault-timeline';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import { normalizeTitle } from '@/lib/notes/wikilinks';
import { VAULT_LABELS } from '@/lib/obsidian/types';
import type { NoteRef } from '@/lib/types';
import { isImagePath, renderableBody } from '@/lib/vault/meta';
import type { VaultFileDTO, Visibility } from '@/lib/vault/types';

export type AgentRef = { id: string; name: string };

type Draft = { baseHash: string; content: string };

const draftKey = (id: string) => `agentdesk:vault:draft:${id}`;

function storedDraft(id: string): Draft | null {
  try {
    return JSON.parse(window.localStorage.getItem(draftKey(id)) ?? 'null') as Draft | null;
  } catch {
    return null;
  }
}

const rawUrl = (id: string) => `/api/vault/files/${id}/raw`;
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Algo ha fallado');

/** One file: read it, edit it, and everything about it. */
export function VaultFile({
  file,
  agents,
  asideOpen,
  onAsideChange,
  onShowExplorer,
  onOpen,
  onChanged,
  onCreate,
  onMove,
  onDelete,
}: {
  file: VaultFileDTO;
  agents: AgentRef[];
  asideOpen: boolean;
  onAsideChange: (open: boolean) => void;
  /** Narrow screens only. */
  onShowExplorer: () => void;
  onOpen: (id: string) => void;
  /** Reload the file and the tree. */
  onChanged: () => Promise<void> | void;
  onCreate: (path: string, content?: string) => Promise<void>;
  onMove: () => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  // A draft outlives a reload or a change of file.
  useEffect(() => {
    const saved = storedDraft(file.id);
    setDraft(saved);
    setEditing(saved !== null);
  }, [file.id]);

  const change = useCallback(
    (next: Draft | null) => {
      setDraft(next);
      try {
        if (next) window.localStorage.setItem(draftKey(file.id), JSON.stringify(next));
        else window.localStorage.removeItem(draftKey(file.id));
      } catch {
        // Storage full or blocked: the draft lives while the page does.
      }
    },
    [file.id],
  );

  // The browser gives `\n` back, so that is what is compared.
  const onDisk = file.content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const content = draft?.content ?? onDisk;
  const dirty = draft !== null && draft.content !== onDisk;
  const conflict = dirty && draft.baseHash !== file.hash;

  async function save(baseHash = draft?.baseHash ?? file.hash) {
    if (!draft) return;
    setBusy(true);
    try {
      await runOperation({ op: 'write', vault: file.vault, path: file.path, content: draft.content, baseHash });
      change(null);
      toast.success('Archivo guardado');
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      // On a refusal too: what is there now is what there is to compare with.
      await onChanged();
      setBusy(false);
    }
  }

  async function keepCopy() {
    if (!draft) return;
    const path = file.path.replace(/\.md$/i, ` (conflicto ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}).md`);
    await onCreate(path, draft.content);
    change(null);
  }

  const links = useMemo(() => new Map(file.links.map((link) => [link.target, link])), [file.links]);
  const noteIndex = useMemo(() => {
    const index = new Map<string, NoteRef>();
    for (const link of file.links) {
      if (link.id) index.set(normalizeTitle(link.target), { id: link.id, title: link.target });
    }
    return index;
  }, [file.links]);
  const body = useMemo(
    () =>
      renderableBody(content, (target) => {
        const link = links.get(target);
        return link?.kind === 'attachment' && link.id ? rawUrl(link.id) : null;
      }),
    [content, links],
  );

  const isNote = file.kind === 'note';

  const properties = (
    <>
      {file.note && (
        <p className="rounded-md border border-border px-2 py-1.5">
          Sincronizada con la nota{' '}
          <Link href={`/notes?note=${file.note.noteId}`} className="underline">
            {file.note.title}
          </Link>
          . Un cambio aquí entra en ella pendiente de revisión.
        </p>
      )}

      <Section id="vault-properties" title="Propiedades">
        <dl className="space-y-1">
          {[
            ['Vault', VAULT_LABELS[file.vault]],
            ['Ruta', file.path],
            ...Object.entries(file.frontmatter).map(([key, value]) => [
              key,
              Array.isArray(value) ? value.join(', ') : value,
            ]),
            ['Indexado', formatTimestamp(file.updatedAt)],
          ].map(([term, value], index) => (
            <div key={`${index}-${term}`} className="flex gap-2">
              <dt className="w-24 shrink-0 truncate text-muted-foreground">{term}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {file.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {file.tags.map((tag) => (
              <li key={tag} className="rounded-full border border-border px-2 py-0.5">
                #{tag}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="vault-access" title="Acceso de agentes" defaultOpen={false}>
        <Access key={`${file.id}:${file.visibility}:${file.shares.length}`} file={file} agents={agents} onChanged={onChanged} />
      </Section>
    </>
  );

  const relations = (
    <>
      <p className="text-2xs text-muted-foreground">Enlaza con</p>
      {file.links.length === 0 && <EmptyState variant="inline" title="Sin enlaces salientes." />}
      <ul className="space-y-0.5">
        {file.links.map((link, index) => (
          <li key={`${index}-${link.target}`}>
            {link.id ? (
              <button type="button" className="max-w-full truncate text-left underline" onClick={() => onOpen(link.id!)}>
                {link.target}
              </button>
            ) : (
              <span className="text-muted-foreground">{link.target} · sin destino</span>
            )}
          </li>
        ))}
      </ul>
      <p className="pt-2 text-2xs text-muted-foreground">Enlazan aquí ({file.backlinks.length})</p>
      {file.backlinks.length === 0 && <p className="text-muted-foreground">Nada enlaza a esta nota.</p>}
      <ul className="space-y-0.5">
        {file.backlinks.map((link) => (
          <li key={link.id}>
            <button type="button" className="max-w-full truncate text-left underline" title={link.path} onClick={() => onOpen(link.id)}>
              {link.title}
            </button>
          </li>
        ))}
      </ul>
    </>
  );

  return (
    <>
      <section aria-label="Archivo" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-1.5">
          <ExplorerButton onClick={onShowExplorer} />
          <div className="min-w-0 flex-1 basis-40">
            <h1 className="truncate text-sm font-semibold">{file.title}</h1>
            <p className="truncate text-2xs text-muted-foreground">
              {VAULT_LABELS[file.vault]} / {file.path}
              {dirty && ' · sin guardar'}
            </p>
          </div>
          {isNote && !file.problem && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-control-sm text-xs"
                aria-pressed={editing}
                onClick={() => setEditing(!editing)}
              >
                {editing ? 'Vista previa' : 'Editar'}
              </Button>
              <Button size="sm" className="h-control-sm gap-1 text-xs" disabled={!dirty || busy || conflict} onClick={() => void save()}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                Guardar
              </Button>
            </>
          )}
          <AsideToggle open={asideOpen} onClick={() => onAsideChange(!asideOpen)} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-control-sm" aria-label="Más opciones del archivo" title="Más opciones">
                <MoreHorizontal className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onMove} className="gap-2">
                <FolderInput className="size-4" />
                Mover o renombrar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onDelete} className="gap-2 text-destructive focus:text-destructive">
                <Trash2 className="size-4" />
                Eliminar…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        {conflict && (
          <div role="alert" className="space-y-2 border-b border-border bg-muted/60 px-3 py-2 text-xs">
            <p className="font-medium">El archivo cambió en el vault mientras lo editabas. No se ha escrito nada.</p>
            <details>
              <summary className="cursor-pointer">Ver lo que hay ahora en el archivo</summary>
              <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-background p-2">{onDisk}</pre>
            </details>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="h-control-sm text-xs" onClick={() => change(null)}>
                Descartar lo mío
              </Button>
              <Button size="sm" variant="outline" className="h-control-sm text-xs" disabled={busy} onClick={() => void save(file.hash)}>
                Sobrescribir con lo mío
              </Button>
              <Button size="sm" className="h-control-sm text-xs" disabled={busy} onClick={() => void keepCopy()}>
                Guardar lo mío como copia
              </Button>
            </div>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {file.problem ? (
            <p className="text-sm text-muted-foreground">No se puede mostrar: {file.problem}.</p>
          ) : !isNote ? (
            <div className="space-y-3">
              {isImagePath(file.path) && (
                // eslint-disable-next-line @next/next/no-img-element -- bytes behind the session
                <img src={rawUrl(file.id)} alt={file.title} className="max-h-[60vh] rounded-md border border-border" />
              )}
              <a href={rawUrl(file.id)} download className="inline-flex items-center gap-1 text-sm underline">
                <Download className="size-4" />
                Descargar ({Math.ceil(file.size / 1024)} kB)
              </a>
            </div>
          ) : editing ? (
            <Textarea
              value={content}
              spellCheck={false}
              aria-label="Contenido del archivo, frontmatter incluido"
              onChange={(event) => change({ baseHash: draft?.baseHash ?? file.hash, content: event.target.value })}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 's') {
                  event.preventDefault();
                  if (dirty && !conflict && !busy) void save();
                }
              }}
              className="h-full min-h-[50vh] resize-none font-mono text-xs"
            />
          ) : (
            <MarkdownView
              source={body}
              title={file.title}
              noteIndex={noteIndex}
              onOpenNote={onOpen}
            />
          )}
        </div>
      </section>

      <AsidePanel open={asideOpen} onOpenChange={onAsideChange}>
        <SideTabs
          label="Detalles del archivo"
          tabs={[
            { id: 'properties', label: 'Propiedades', icon: SlidersHorizontal, content: properties },
            {
              id: 'activity',
              label: 'Actividad',
              icon: History,
              content: isNote ? (
                <VaultTimeline
                  key={`${file.id}:${file.hash}`}
                  file={file}
                  onRestore={(version) => {
                    change({ baseHash: file.hash, content: version.content.replace(/\r\n/g, '\n') });
                    setEditing(true);
                    toast.info('Versión cargada en el editor: pulsa «Guardar» para restaurarla');
                  }}
                />
              ) : (
                <p className="text-muted-foreground">Los adjuntos no tienen historial.</p>
              ),
            },
            {
              id: 'links',
              label: 'Enlaces',
              icon: Link2,
              content: isNote ? relations : <EmptyState variant="inline" title="Sin enlaces." />,
            },
          ]}
        />
      </AsidePanel>
    </>
  );
}

const VISIBILITY: Record<Visibility, string> = {
  private: 'Privado',
  shared: 'Compartido',
  workspace: 'Workspace',
};

function Access({
  file,
  agents,
  onChanged,
}: {
  file: VaultFileDTO;
  agents: AgentRef[];
  onChanged: () => Promise<void> | void;
}) {
  const [visibility, setVisibility] = useState(file.visibility);
  const [levels, setLevels] = useState<Record<string, string>>(
    Object.fromEntries(file.shares.map((share) => [share.agentId, share.canWrite ? 'write' : 'read'])),
  );
  const select = 'h-7 rounded-md border border-input bg-background px-1 text-xs';

  async function save() {
    try {
      await api.put(`/api/vault/files/${file.id}/access`, {
        visibility,
        shares: Object.entries(levels)
          .filter(([, level]) => level !== 'none')
          .map(([agentId, level]) => ({ agentId, canWrite: level === 'write' })),
      });
      toast.success('Acceso actualizado');
      await onChanged();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2">
        <span className="flex-1">Visibilidad</span>
        <select className={select} value={visibility} onChange={(event) => setVisibility(event.target.value as Visibility)}>
          {Object.entries(VISIBILITY).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {visibility === 'shared' &&
        agents.map((agent) => (
          <label key={agent.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{agent.name}</span>
            <select
              className={select}
              value={levels[agent.id] ?? 'none'}
              onChange={(event) => setLevels({ ...levels, [agent.id]: event.target.value })}
            >
              <option value="none">Sin acceso</option>
              <option value="read">Leer</option>
              <option value="write">Proponer cambios</option>
            </select>
          </label>
        ))}
      <Button size="sm" variant="outline" className="h-control-sm text-xs" onClick={() => void save()}>
        Guardar acceso
      </Button>
    </div>
  );
}
