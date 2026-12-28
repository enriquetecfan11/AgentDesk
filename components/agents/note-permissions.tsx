'use client';

import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NOTE_SCOPES, scopeLabel } from '@/lib/agent-token';
import { api } from '@/lib/api-client';

/** The ceiling for every token of the agent. Removing one trims existing tokens. */
export function NotePermissions({
  agentId,
  granted,
  onSaved,
}: {
  agentId: string;
  granted: string[];
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState(granted);
  const [busy, setBusy] = useState(false);

  const changed =
    selected.length !== granted.length || selected.some((scope) => !granted.includes(scope));

  async function save() {
    setBusy(true);
    try {
      await api.patch(`/api/agents/${agentId}`, { notePermissions: selected });
      toast.success('Permisos de notas guardados');
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudieron guardar los permisos');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-border bg-card p-3">
      <div>
        <h2 className="text-sm font-medium">Permisos de notas</h2>
        <p className="text-[11px] text-muted-foreground">
          Lo máximo que puede hacer cualquier token de este agente. Al quitar un permiso también se
          quita de sus tokens.
        </p>
      </div>

      <div className="grid gap-1.5 sm:grid-cols-2">
        {NOTE_SCOPES.map((scope) => (
          <div key={scope} className="flex items-start gap-2">
            <Checkbox
              id={`permission-${scope}`}
              className="mt-0.5"
              checked={selected.includes(scope)}
              onCheckedChange={(checked) =>
                setSelected((previous) =>
                  checked === true
                    ? [...previous, scope]
                    : previous.filter((value) => value !== scope),
                )
              }
            />
            <Label htmlFor={`permission-${scope}`} className="text-xs font-normal leading-tight">
              {scopeLabel(scope)}
              <span className="ml-1 font-mono text-[10px] text-muted-foreground">{scope}</span>
            </Label>
          </div>
        ))}
      </div>

      {changed && (
        <Button size="sm" className="h-8 gap-1.5 text-xs" disabled={busy} onClick={() => void save()}>
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          Guardar permisos
        </Button>
      )}
    </section>
  );
}
