'use client';

import { ArrowDown, ArrowUp, Check, FolderCog, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api-client';
import type { AgentDTO, AgentGroupDTO } from '@/lib/types';

/** Create, rename, reorder and delete the folders of the agents screen. */
export function GroupsDialog({
  groups,
  agents,
  onChanged,
}: {
  groups: AgentGroupDTO[];
  agents: AgentDTO[];
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el grupo');
      return false;
    } finally {
      // Also after a failure: a reorder may have been applied only in part.
      onChanged();
      setBusy(false);
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length === 0) return;
    if (await run(() => api.post('/api/agent-groups', { name: name.trim() }))) setName('');
  }

  /** Renumbers the whole list, so equal positions never get stuck. */
  function move(index: number, offset: -1 | 1) {
    const next = [...groups];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];

    void run(async () => {
      for (const [sortOrder, group] of next.entries()) {
        if (group.sortOrder !== sortOrder) {
          await api.patch(`/api/agent-groups/${group.id}`, { sortOrder });
        }
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <Button
        size="sm"
        variant="outline"
        className="h-control gap-1.5 text-xs"
        onClick={() => setOpen(true)}
      >
        <FolderCog className="size-3.5" />
        Grupos
      </Button>

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Grupos de agentes</DialogTitle>
          <DialogDescription>
            Al eliminar un grupo, sus agentes se conservan sin grupo. El grupo de cada agente se
            elige al editarlo en su ficha.
          </DialogDescription>
        </DialogHeader>

        <ul className="divide-y divide-border">
          {groups.map((group, index) => (
            <GroupRow
              key={group.id}
              group={group}
              members={agents.filter((agent) => agent.groupId === group.id).length}
              busy={busy}
              onRename={(next) =>
                void run(() => api.patch(`/api/agent-groups/${group.id}`, { name: next }))
              }
              onUp={index > 0 ? () => move(index, -1) : undefined}
              onDown={index < groups.length - 1 ? () => move(index, 1) : undefined}
              onDelete={() => {
                if (!window.confirm(`¿Eliminar el grupo «${group.name}»?`)) return;
                void run(() => api.del(`/api/agent-groups/${group.id}`));
              }}
            />
          ))}
        </ul>

        <form onSubmit={create} className="flex gap-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nuevo grupo"
            aria-label="Nombre del nuevo grupo"
            maxLength={60}
          />
          <Button type="submit" disabled={busy || name.trim().length === 0} className="gap-1.5">
            <Plus className="size-3.5" />
            Crear
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GroupRow({
  group,
  members,
  busy,
  onRename,
  onUp,
  onDown,
  onDelete,
}: {
  group: AgentGroupDTO;
  members: number;
  busy: boolean;
  onRename: (name: string) => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(group.name);
  const changed = name.trim().length > 0 && name.trim() !== group.name;

  return (
    <li className="py-1">
      <form
        className="flex items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) onRename(name.trim());
        }}
      >
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label={`Nombre del grupo ${group.name}`}
          maxLength={60}
          className="h-control min-w-0 text-xs"
        />
        <span
          className="w-8 shrink-0 text-right text-2xs tabular-nums text-muted-foreground"
          title="Agentes en el grupo"
        >
          {members}
        </span>
        {changed && (
          <Button type="submit" size="icon" variant="ghost" className="size-control shrink-0" disabled={busy} aria-label="Guardar nombre">
            <Check className="size-4" />
          </Button>
        )}
        <Button type="button" size="icon" variant="ghost" className="size-control shrink-0" disabled={busy || !onUp} onClick={onUp} aria-label={`Subir ${group.name}`}>
          <ArrowUp className="size-4" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-control shrink-0" disabled={busy || !onDown} onClick={onDown} aria-label={`Bajar ${group.name}`}>
          <ArrowDown className="size-4" />
        </Button>
        <Button type="button" size="icon" variant="ghost" className="size-control shrink-0" disabled={busy} onClick={onDelete} aria-label={`Eliminar ${group.name}`}>
          <Trash2 className="size-4" />
        </Button>
      </form>
    </li>
  );
}
