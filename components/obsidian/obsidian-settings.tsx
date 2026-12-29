'use client';

import { ArrowDown, ArrowUp, Check, Loader2, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { FilterSelect } from '@/components/notes/filter-select';
import { FilePicker } from '@/components/notes/note-sync';
import { SettingsCard, SettingsSection } from '@/components/settings/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { formatTimestamp } from '@/lib/dates';
import {
  SYNC_STATUS_LABELS,
  VAULT_LABELS,
  type ObsidianOverviewDTO,
  type VaultId,
} from '@/lib/obsidian/types';
import type { NoteOrganizationDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const REFRESH_MS = 5000;
const JOB_LABELS: Record<string, string> = {
  scan: 'Revisión',
  sync: 'Sincronización',
  export: 'Exportación',
  link: 'Vinculación',
  adopt: 'Importación',
  resolve: 'Resolución',
};

const TABS = [
  { id: 'config', label: 'Configuración' },
  { id: 'rules', label: 'Reglas' },
  { id: 'sync', label: 'Sincronización' },
  { id: 'history', label: 'Historial' },
] as const;
type TabId = (typeof TABS)[number]['id'];

type Run = (action: () => Promise<unknown>, done?: string) => Promise<boolean>;

const DESCRIPTION = 'Vaults, destino de las notas y estado de la sincronización.';

export function ObsidianSettings({ organization }: { organization: NoteOrganizationDTO }) {
  const [data, setData] = useState<ObsidianOverviewDTO | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<TabId>('config');
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.get<ObsidianOverviewDTO>('/api/obsidian'));
      setFailed(false);
    } catch {
      // The last state stays on screen.
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run: Run = async (action, done) => {
    try {
      await action();
      if (done) toast.success(done);
      await load();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo completar');
      return false;
    }
  };

  if (!data) {
    return (
      <SettingsSection title="Obsidian" description={DESCRIPTION}>
        <div role="status" className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground">
          {failed ? (
            <span className="flex flex-wrap items-center gap-2">
              No se pudo cargar el estado de la integración.
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void load()}>
                Reintentar
              </Button>
            </span>
          ) : (
            'Cargando…'
          )}
        </div>
      </SettingsSection>
    );
  }

  const { settings, worker } = data;

  async function toggle(enabled: boolean) {
    setToggling(true);
    await run(
      () => api.patch('/api/obsidian', { enabled }),
      enabled ? 'Integración activada' : 'Integración desactivada',
    );
    setToggling(false);
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = TABS.findIndex((item) => item.id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    setTab(next.id);
    event.currentTarget.querySelector<HTMLButtonElement>(`#obsidian-tab-${next.id}`)?.focus();
  }

  // Panels stay mounted so a half-filled form survives a change of tab.
  const panel = (id: TabId, children: ReactNode) => (
    <div
      role="tabpanel"
      id={`obsidian-panel-${id}`}
      aria-labelledby={`obsidian-tab-${id}`}
      hidden={tab !== id}
      className="space-y-4"
    >
      {children}
    </div>
  );

  return (
    <SettingsSection
      title="Obsidian"
      description={DESCRIPTION}
      actions={
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn('size-2 rounded-full', worker.online ? 'bg-success' : 'bg-warning')}
          />
          {worker.online ? 'Worker en marcha' : 'El worker no responde'}
        </span>
      }
    >
      <div
        role="tablist"
        aria-label="Obsidian"
        onKeyDown={move}
        className="flex gap-4 overflow-x-auto border-b border-border"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            id={`obsidian-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            aria-controls={`obsidian-panel-${item.id}`}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            className={cn(
              '-mb-px h-9 shrink-0 border-b-2 text-[13px] transition-colors',
              tab === item.id
                ? 'border-foreground font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
            {item.id === 'rules' && data.rules.length > 0 && (
              <span className="ml-1 tabular-nums opacity-70">{data.rules.length}</span>
            )}
            {item.id === 'sync' && data.issues.length > 0 && (
              <span className="ml-1 tabular-nums text-amber-600 dark:text-amber-400">
                {data.issues.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {panel(
        'config',
        <>
          <SettingsCard
            title="Integración"
            description={toggling ? 'Guardando…' : settings.enabled ? 'Activada.' : 'Desactivada.'}
            action={
              <Switch
                checked={settings.enabled}
                disabled={toggling}
                aria-label="Activar la integración"
                onCheckedChange={(enabled) => void toggle(enabled)}
              />
            }
          >
            <p className="px-4 py-3 text-xs text-muted-foreground">
              Permite exportar, vincular y sincronizar notas con los vaults.
            </p>
          </SettingsCard>
          <FoldersForm settings={settings} run={run} />
        </>,
      )}

      {panel('rules', <Rules data={data} organization={organization} run={run} />)}

      {panel(
        'sync',
        <>
          <SettingsCard
            title="Vaults"
            description={
              !worker.online && worker.seenAt
                ? `Última señal del worker: ${formatTimestamp(worker.seenAt)}.`
                : undefined
            }
            action={
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={!settings.enabled}
                onClick={() =>
                  void run(() => api.post('/api/obsidian/jobs', { type: 'scan' }), 'Revisión en cola')
                }
              >
                Revisar vaults
              </Button>
            }
          >
            <dl className="divide-y divide-border text-sm">
              {(['main', 'discarded'] as const).map((id) => (
                <div key={id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <dt className="text-muted-foreground">{VAULT_LABELS[id]}</dt>
                  <dd>
                    {!worker.online ? 'Sin datos' : worker.vaults[id] ? 'Disponible' : 'No disponible'}
                  </dd>
                </div>
              ))}
            </dl>
          </SettingsCard>

          <SettingsCard title="Notas pendientes">
            <ul className="divide-y divide-border text-xs">
              {data.issues.map((issue) => (
                <li key={issue.noteId} className="px-4 py-2">
                  <Link href={`/notes?note=${issue.noteId}`} className="underline underline-offset-4">
                    {issue.title}
                  </Link>{' '}
                  · {SYNC_STATUS_LABELS[issue.status]}
                  {issue.message && <span className="text-muted-foreground"> · {issue.message}</span>}
                </li>
              ))}
              {data.issues.length === 0 && (
                <li className="px-4 py-3 text-muted-foreground">No hay notas pendientes.</li>
              )}
            </ul>
          </SettingsCard>

          <SettingsCard title="Crear una nota desde un archivo" className="p-4">
            {settings.enabled ? (
              // Mounted only when visible: the picker searches on mount.
              tab === 'sync' && (
                <FilePicker
                  action="Importar"
                  onPick={(vault, path) =>
                    void run(
                      () => api.post('/api/obsidian/jobs', { type: 'adopt', vault, path }),
                      'Importación en cola',
                    )
                  }
                />
              )
            ) : (
              <p className="text-xs text-muted-foreground">Activa la integración para importar.</p>
            )}
          </SettingsCard>
        </>,
      )}

      {panel(
        'history',
        <SettingsCard title="Operaciones e historial">
          <ul className="divide-y divide-border text-xs">
            {data.jobs.map((job) => (
              <li key={job.id} className={cn('px-4 py-2', job.status === 'failed' && 'text-destructive')}>
                <span className="block text-muted-foreground">{formatTimestamp(job.createdAt)}</span>
                {JOB_LABELS[job.type] ?? job.type} ·{' '}
                {job.status === 'failed' ? `falló: ${job.error}` : `en cola (intentos: ${job.attempts})`}
              </li>
            ))}
            {data.log.map((entry) => (
              <li key={entry.id} className={cn('break-words px-4 py-2', entry.level === 'error' && 'text-destructive')}>
                <span className="block text-muted-foreground">{formatTimestamp(entry.createdAt)}</span>
                {entry.message}
                {entry.path && <span className="text-muted-foreground"> · {entry.path}</span>}
              </li>
            ))}
            {data.jobs.length + data.log.length === 0 && (
              <li className="px-4 py-3 text-muted-foreground">Todavía no hay actividad.</li>
            )}
          </ul>
        </SettingsCard>,
      )}
    </SettingsSection>
  );
}

/**
 * Folders and scan interval. Without a draft the fields follow the server, so
 * the periodic refresh never overwrites what is being typed.
 */
function FoldersForm({ settings, run }: { settings: ObsidianOverviewDTO['settings']; run: Run }) {
  const saved = {
    main: settings.mainDefaultDir,
    discarded: settings.discardedDefaultDir,
    interval: String(settings.scanIntervalSeconds),
  };
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const values = draft ?? saved;
  const dirty =
    draft !== null &&
    (draft.main !== saved.main ||
      draft.discarded !== saved.discarded ||
      draft.interval !== saved.interval);

  function change(key: keyof typeof saved, value: string) {
    setDraft({ ...values, [key]: value });
    setStatus('idle');
  }

  async function save() {
    setStatus('saving');
    const ok = await run(() =>
      api.patch('/api/obsidian', {
        mainDefaultDir: values.main,
        discardedDefaultDir: values.discarded,
        scanIntervalSeconds: Number(values.interval),
      }),
    );
    if (ok) setDraft(null);
    setStatus(ok ? 'saved' : 'error');
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SettingsCard title="Carpetas y revisión">
        <fieldset disabled={status === 'saving'} className="grid gap-3 p-4 sm:grid-cols-2">
          <Field
            label="Carpeta por defecto (principal)"
            value={values.main}
            onChange={(value) => change('main', value)}
          />
          <Field
            label="Carpeta por defecto (descartes)"
            value={values.discarded}
            onChange={(value) => change('discarded', value)}
          />
          <Field
            label="Revisar cada (segundos)"
            hint="Entre 15 y 3600."
            type="number"
            min={15}
            max={3600}
            value={values.interval}
            onChange={(value) => change('interval', value)}
          />
        </fieldset>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-2.5">
          <SaveState status={status} dirty={dirty} />
          {dirty && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              disabled={status === 'saving'}
              onClick={() => {
                setDraft(null);
                setStatus('idle');
              }}
            >
              Descartar
            </Button>
          )}
          <Button type="submit" size="sm" className="h-8 text-xs" disabled={!dirty || status === 'saving'}>
            Guardar cambios
          </Button>
        </div>
      </SettingsCard>
    </form>
  );
}

function SaveState({ status, dirty }: { status: string; dirty: boolean }) {
  let content: ReactNode = null;
  let tone = 'text-muted-foreground';

  if (status === 'saving') {
    content = (
      <>
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Guardando…
      </>
    );
  } else if (status === 'error') {
    tone = 'text-destructive';
    content = (
      <>
        <TriangleAlert className="size-3.5" aria-hidden />
        No se pudo guardar
      </>
    );
  } else if (dirty) {
    tone = 'text-amber-600 dark:text-amber-400';
    content = 'Cambios sin guardar';
  } else if (status === 'saved') {
    tone = 'text-emerald-600 dark:text-emerald-500';
    content = (
      <>
        <Check className="size-3.5" aria-hidden />
        Guardado
      </>
    );
  }

  return (
    <span role="status" className={cn('mr-auto flex items-center gap-1.5 text-xs', tone)}>
      {content}
    </span>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  ...props
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium">{label}</span>
      <Input
        {...props}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 text-xs"
      />
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Rules({
  data,
  organization,
  run,
}: {
  data: ObsidianOverviewDTO;
  organization: NoteOrganizationDTO;
  run: Run;
}) {
  const { rules } = data;
  const name = (list: { id: string }[], id: string | null, label: (item: never) => string) => {
    const item = list.find((candidate) => candidate.id === id);
    return item ? label(item as never) : null;
  };

  return (
    <>
      <SettingsCard title="Reglas de destino" description="Se aplica la primera que coincide.">
        <ol className="divide-y divide-border text-xs">
          {rules.map((rule, index) => (
            <li key={rule.id} className="flex items-center gap-2 py-1.5 pl-4 pr-2">
              <span className="w-4 shrink-0 tabular-nums text-muted-foreground">{index + 1}</span>
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-muted-foreground">
                  {[
                    VAULT_LABELS[rule.vault],
                    name(organization.folders, rule.folderId, (item: { path: string }) => item.path),
                    name(organization.categories, rule.categoryId, (item: { name: string }) => item.name),
                    name(organization.tags, rule.tagId, (item: { name: string }) => `#${item.name}`),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                → {rule.directory || '(raíz)'}
              </span>
              {(['up', 'down'] as const).map((direction) => (
                <Button
                  key={direction}
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  disabled={index === (direction === 'up' ? 0 : rules.length - 1)}
                  aria-label={direction === 'up' ? 'Subir' : 'Bajar'}
                  onClick={() =>
                    void run(() => api.patch(`/api/obsidian/rules/${rule.id}`, { direction }))
                  }
                >
                  {direction === 'up' ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
                </Button>
              ))}
              <ConfirmButton
                title="¿Eliminar la regla?"
                description="Solo afecta a las sugerencias futuras; no mueve ningún archivo."
                action="Eliminar"
                onConfirm={() =>
                  void run(() => api.del(`/api/obsidian/rules/${rule.id}`), 'Regla eliminada')
                }
              >
                <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Eliminar regla">
                  <Trash2 className="size-3.5" />
                </Button>
              </ConfirmButton>
            </li>
          ))}
          {rules.length === 0 && (
            <li className="px-4 py-3 text-muted-foreground">Sin reglas: se usa la carpeta por defecto.</li>
          )}
        </ol>
      </SettingsCard>

      <RuleForm
        organization={organization}
        onCreate={(rule) => run(() => api.post('/api/obsidian/rules', rule), 'Regla creada')}
      />
    </>
  );
}

function RuleForm({
  organization,
  onCreate,
}: {
  organization: NoteOrganizationDTO;
  onCreate: (rule: Record<string, unknown>) => Promise<boolean>;
}) {
  const [vault, setVault] = useState<VaultId>('main');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [directory, setDirectory] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    const ok = await onCreate({ vault, folderId, categoryId, tagId, directory });
    if (ok) {
      setFolderId(null);
      setCategoryId(null);
      setTagId(null);
      setDirectory('');
    }
    setBusy(false);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void create();
      }}
    >
      <SettingsCard title="Nueva regla">
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <span className="block text-[11px] text-muted-foreground">Vault</span>
            <div role="group" aria-label="Vault" className="flex gap-1">
              {(['main', 'discarded'] as const).map((id) => (
                <Button
                  key={id}
                  type="button"
                  size="sm"
                  className="h-8 text-xs"
                  variant={vault === id ? 'secondary' : 'ghost'}
                  aria-pressed={vault === id}
                  onClick={() => setVault(id)}
                >
                  {VAULT_LABELS[id]}
                </Button>
              ))}
            </div>
          </div>
          <FilterSelect
            label="Carpeta"
            empty="Cualquier carpeta"
            value={folderId}
            options={organization.folders.map((folder) => ({ value: folder.id, label: folder.path }))}
            onChange={setFolderId}
          />
          <FilterSelect
            label="Categoría"
            empty="Cualquier categoría"
            value={categoryId}
            options={organization.categories.map((item) => ({ value: item.id, label: item.name }))}
            onChange={setCategoryId}
          />
          <FilterSelect
            label="Etiqueta"
            empty="Cualquier etiqueta"
            value={tagId}
            options={organization.tags.map((item) => ({ value: item.id, label: item.name }))}
            onChange={setTagId}
          />
          <label className="block space-y-1">
            <span className="text-[11px] text-muted-foreground">Carpeta de destino en el vault</span>
            <Input
              value={directory}
              onChange={(event) => setDirectory(event.target.value)}
              placeholder="(raíz)"
              className="h-8 text-xs"
            />
          </label>
        </div>
        <div className="flex justify-end border-t border-border px-4 py-2.5">
          <Button type="submit" size="sm" className="h-8 text-xs" disabled={busy}>
            {busy ? 'Guardando…' : 'Añadir regla'}
          </Button>
        </div>
      </SettingsCard>
    </form>
  );
}
