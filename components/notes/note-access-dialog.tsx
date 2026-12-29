'use client';

import { Loader2, Lock } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/lib/api-client';
import type { AgentDTO, NoteAccessDTO, NoteVisibility } from '@/lib/types';

const VISIBILITY: Record<NoteVisibility, string> = {
  private: 'Privada',
  shared: 'Compartida',
  workspace: 'Workspace',
};

const HELP: Record<NoteVisibility, string> = {
  private: 'Solo tú, su autor y los agentes con lectura de todas las notas.',
  shared: 'Además, los agentes de la lista, con lectura o escritura.',
  workspace: 'La leen todos los agentes con lectura de compartidas. Escribir sigue exigiendo estar en la lista.',
};

type Level = 'none' | 'read' | 'write';

/** Visibility and ACL of one note. Loaded on open, saved in one go. */
export function NoteAccessDialog({
  noteId,
  onSave,
}: {
  noteId: string;
  /** Saves with the revision the editor holds; reports its own errors. */
  onSave: (access: Omit<NoteAccessDTO, 'revision'>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [agents, setAgents] = useState<AgentDTO[] | null>(null);
  const [visibility, setVisibility] = useState<NoteVisibility>('private');
  const [levels, setLevels] = useState<Record<string, Level>>({});

  async function load() {
    setOpen(true);
    setAgents(null);
    try {
      const [access, list] = await Promise.all([
        api.get<NoteAccessDTO>(`/api/notes/${noteId}/access`),
        api.get<{ agents: AgentDTO[] }>('/api/agents?archived=true'),
      ]);
      setVisibility(access.visibility);
      setLevels(
        Object.fromEntries(
          access.shares.map((share) => [share.agentId, share.canWrite ? 'write' : 'read']),
        ),
      );
      setAgents(list.agents);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cargar el acceso');
      setOpen(false);
    }
  }

  async function save() {
    setBusy(true);
    const ok = await onSave({
      visibility,
      shares: Object.entries(levels)
        .filter(([, level]) => level !== 'none')
        .map(([agentId, level]) => ({ agentId, canWrite: level === 'write' })),
    });
    setBusy(false);

    if (ok) {
      toast.success('Acceso actualizado');
      setOpen(false);
    }
  }

  // Registered-only agents cannot read anything, so they are only listed if
  // they already have an entry.
  const listed = agents?.filter((agent) => agent.directAccess || levels[agent.id]) ?? [];

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <Button variant="ghost" size="sm" className="h-control gap-1.5 text-xs" onClick={() => void load()}>
        <Lock className="size-3.5" />
        Acceso
      </Button>

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Acceso a la nota</DialogTitle>
          <DialogDescription>{HELP[visibility]}</DialogDescription>
        </DialogHeader>

        {agents === null ? (
          <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
        ) : (
          <div className="space-y-3">
            <Select value={visibility} onValueChange={(next) => setVisibility(next as NoteVisibility)}>
              <SelectTrigger aria-label="Visibilidad">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(VISIBILITY) as NoteVisibility[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {VISIBILITY[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {visibility !== 'private' && (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto">
                {listed.map((agent) => (
                  <li key={agent.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm">{agent.name}</span>
                    <Select
                      value={levels[agent.id] ?? 'none'}
                      onValueChange={(next) =>
                        setLevels((previous) => ({ ...previous, [agent.id]: next as Level }))
                      }
                    >
                      <SelectTrigger className="h-control w-40 text-xs" aria-label={`Acceso de ${agent.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sin entrada</SelectItem>
                        <SelectItem value="read">Lectura</SelectItem>
                        <SelectItem value="write">Lectura y escritura</SelectItem>
                      </SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={busy || agents === null}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
