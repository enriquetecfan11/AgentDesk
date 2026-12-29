'use client';

import { ChevronRight, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { AgentPlacementFields, type AgentPlacement } from '@/components/agents/agent-fields';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import type { AgentDTO, AgentGroupDTO } from '@/lib/types';

const EMPTY_PLACEMENT: AgentPlacement = { groupId: null, platform: '', directAccess: false };

/** Creating an agent: the essentials up front, the rest one click away. */
export function NewAgentDialog({
  open,
  onOpenChange,
  groups,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: AgentGroupDTO[];
  onCreated: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [capabilities, setCapabilities] = useState('');
  const [placement, setPlacement] = useState<AgentPlacement>(EMPTY_PLACEMENT);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length === 0) {
      toast.error('El nombre es obligatorio');
      return;
    }

    setBusy(true);
    try {
      const { agent } = await api.post<{ agent: AgentDTO }>('/api/agents', {
        name: name.trim(),
        description: description.trim() || null,
        ...placement,
        platform: placement.platform.trim() || null,
        capabilities: capabilities
          .split(',')
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      });

      toast.success(`Agente «${agent.name}» creado`, {
        action: {
          label: 'Abrir ficha',
          onClick: () => router.push(`/agents/${agent.id}?tab=conexion`),
        },
      });
      onOpenChange(false);
      setName('');
      setDescription('');
      setCapabilities('');
      setPlacement(EMPTY_PLACEMENT);
      onCreated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear el agente');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Nuevo agente</DialogTitle>
            <DialogDescription>El token se crea después, desde su ficha.</DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="agent-name">Nombre</Label>
              <Input
                id="agent-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="p. ej. Wazuh triage"
                autoFocus
              />
            </div>

            <AgentPlacementFields
              idPrefix="agent"
              groups={groups}
              value={placement}
              onChange={setPlacement}
            />

            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" />
                Más detalles
              </summary>
              <div className="space-y-3 pt-3">
                <div className="space-y-1.5">
                  <Label htmlFor="agent-description">Descripción</Label>
                  <Textarea
                    id="agent-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Qué hace y con qué límites"
                    rows={3}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="agent-capabilities">Capacidades</Label>
                  <Input
                    id="agent-capabilities"
                    value={capabilities}
                    onChange={(event) => setCapabilities(event.target.value)}
                    placeholder="revisar CVEs, escribir informes"
                  />
                  <p className="text-[11px] text-muted-foreground">Separadas por comas.</p>
                </div>
              </div>
            </details>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
              Crear agente
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
