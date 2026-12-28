'use client';

import { ArrowDown, ArrowUp, NotebookPen, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { ConfirmButton } from '@/components/notes/confirm-button';
import { FilterSelect } from '@/components/notes/filter-select';
import { FilePicker } from '@/components/notes/note-sync';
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

const REFRESH_MS = 5000;
const JOB_LABELS: Record<string, string> = {
  scan: 'Revisión',
  sync: 'Sincronización',
  export: 'Exportación',
  link: 'Vinculación',
  adopt: 'Importación',
  resolve: 'Resolución',
};

export function ObsidianSettings({ organization }: { organization: NoteOrganizationDTO }) {
  const [data, setData] = useState<ObsidianOverviewDTO | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.get<ObsidianOverviewDTO>('/api/obsidian'));
    } catch {
      // The last state stays on screen.
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action: () => Promise<unknown>, done?: string) {
    try {
      await action();
      if (done) toast.success(done);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo completar');
    }
  }

  if (!data) return null;
  const { settings, worker, rules } = data;

  const name = (list: { id: string }[], id: string | null, label: (item: never) => string) => {
    const item = list.find((candidate) => candidate.id === id);
    return item ? label(item as never) : null;
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <NotebookPen className="size-4 text-muted-foreground" />
          Obsidian
        </h2>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!settings.enabled}
            onClick={() =>
              void run(() => api.post('/api/obsidian/jobs', { type: 'scan' }), 'Revisión en cola')
            }
          >
            Revisar vaults
          </Button>
          <Switch
            checked={settings.enabled}
            aria-label="Activar la integración"
            onCheckedChange={(enabled) => void run(() => api.patch('/api/obsidian', { enabled }))}
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {worker.online ? 'Worker en marcha.' : 'El worker no responde.'}
        {worker.online &&
          (['main', 'discarded'] as const).map(
            (id) =>
              ` Vault ${VAULT_LABELS[id].toLowerCase()}: ${worker.vaults[id] ? 'disponible' : 'no disponible'}.`,
          )}
        {!worker.online && worker.seenAt && ` Última señal: ${formatTimestamp(worker.seenAt)}.`}
      </p>

      <form
        key={`${settings.mainDefaultDir}|${settings.discardedDefaultDir}|${settings.scanIntervalSeconds}`}
        className="grid gap-2 sm:grid-cols-[1fr_1fr_7rem_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run(
            () =>
              api.patch('/api/obsidian', {
                mainDefaultDir: String(form.get('main')),
                discardedDefaultDir: String(form.get('discarded')),
                scanIntervalSeconds: Number(form.get('interval')),
              }),
            'Guardado',
          );
        }}
      >
        <Field label="Carpeta por defecto (principal)" name="main" value={settings.mainDefaultDir} />
        <Field
          label="Carpeta por defecto (descartes)"
          name="discarded"
          value={settings.discardedDefaultDir}
        />
        <Field label="Revisar cada (s)" name="interval" value={String(settings.scanIntervalSeconds)} />
        <Button type="submit" size="sm" variant="outline" className="self-end">
          Guardar
        </Button>
      </form>

      <h3 className="text-xs font-medium">Reglas de destino (se aplica la primera que coincide)</h3>
      <ul className="divide-y divide-border rounded-lg border border-border text-xs">
        {rules.map((rule) => (
          <li key={rule.id} className="flex items-center gap-2 px-3 py-1.5">
            <span className="min-w-0 flex-1 break-words">
              {[
                VAULT_LABELS[rule.vault],
                name(organization.folders, rule.folderId, (item: { path: string }) => item.path),
                name(organization.categories, rule.categoryId, (item: { name: string }) => item.name),
                name(organization.tags, rule.tagId, (item: { name: string }) => `#${item.name}`),
              ]
                .filter(Boolean)
                .join(' · ')}
              {' → '}
              {rule.directory || '(raíz)'}
            </span>
            {(['up', 'down'] as const).map((direction) => (
              <Button
                key={direction}
                variant="ghost"
                size="icon"
                className="size-7"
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
              onConfirm={() => void run(() => api.del(`/api/obsidian/rules/${rule.id}`))}
            >
              <Button variant="ghost" size="icon" className="size-7" aria-label="Eliminar regla">
                <Trash2 className="size-3.5" />
              </Button>
            </ConfirmButton>
          </li>
        ))}
        {rules.length === 0 && (
          <li className="px-3 py-2 text-muted-foreground">Sin reglas: se usa la carpeta por defecto.</li>
        )}
      </ul>
      <RuleForm
        organization={organization}
        onCreate={(rule) => void run(() => api.post('/api/obsidian/rules', rule), 'Regla creada')}
      />

      {data.issues.length > 0 && (
        <>
          <h3 className="text-xs font-medium">Notas pendientes</h3>
          <ul className="space-y-1 text-xs">
            {data.issues.map((issue) => (
              <li key={issue.noteId}>
                <Link href={`/notes?note=${issue.noteId}`} className="underline underline-offset-4">
                  {issue.title}
                </Link>{' '}
                · {SYNC_STATUS_LABELS[issue.status]}
                {issue.message && <span className="text-muted-foreground"> · {issue.message}</span>}
              </li>
            ))}
          </ul>
        </>
      )}

      {settings.enabled && (
        <details className="text-xs">
          <summary className="cursor-pointer font-medium">Crear una nota desde un archivo</summary>
          <div className="pt-2">
            <FilePicker
              action="Importar"
              onPick={(vault, path) =>
                void run(
                  () => api.post('/api/obsidian/jobs', { type: 'adopt', vault, path }),
                  'Importación en cola',
                )
              }
            />
          </div>
        </details>
      )}

      <details className="text-xs">
        <summary className="cursor-pointer font-medium">Operaciones e historial</summary>
        <ul className="max-h-72 space-y-1 overflow-y-auto pt-2">
          {data.jobs.map((job) => (
            <li key={job.id} className={job.status === 'failed' ? 'text-destructive' : ''}>
              {formatTimestamp(job.createdAt)} · {JOB_LABELS[job.type] ?? job.type} ·{' '}
              {job.status === 'failed' ? `falló: ${job.error}` : `en cola (intentos: ${job.attempts})`}
            </li>
          ))}
          {data.log.map((entry) => (
            <li key={entry.id} className={entry.level === 'error' ? 'text-destructive' : ''}>
              {formatTimestamp(entry.createdAt)} · {entry.message}
              {entry.path && <span className="text-muted-foreground"> · {entry.path}</span>}
            </li>
          ))}
          {data.jobs.length + data.log.length === 0 && (
            <li className="text-muted-foreground">Todavía no hay actividad.</li>
          )}
        </ul>
      </details>
    </section>
  );
}

function Field({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <label className="space-y-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <Input name={name} defaultValue={value} className="h-8 text-xs" />
    </label>
  );
}

function RuleForm({
  organization,
  onCreate,
}: {
  organization: NoteOrganizationDTO;
  onCreate: (rule: Record<string, unknown>) => void;
}) {
  const [vault, setVault] = useState<VaultId>('main');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [directory, setDirectory] = useState('');

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="flex gap-1">
        {(['main', 'discarded'] as const).map((id) => (
          <Button
            key={id}
            size="sm"
            variant={vault === id ? 'secondary' : 'ghost'}
            aria-pressed={vault === id}
            onClick={() => setVault(id)}
          >
            {VAULT_LABELS[id]}
          </Button>
        ))}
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
      <Input
        value={directory}
        onChange={(event) => setDirectory(event.target.value)}
        placeholder="Carpeta de destino en el vault"
        aria-label="Carpeta de destino"
        className="h-8 text-xs"
      />
      <Button
        size="sm"
        variant="outline"
        onClick={() => onCreate({ vault, folderId, categoryId, tagId, directory })}
      >
        Añadir regla
      </Button>
    </div>
  );
}
