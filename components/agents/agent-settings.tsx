'use client';

import { Loader2, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

import { AgentPlacementFields, type AgentPlacement } from '@/components/agents/agent-fields';
import { AgentPanel } from '@/components/agents/agent-panel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { AGENT_STATUS_META } from '@/lib/constants';
import type { AgentDTO, AgentGroupDTO } from '@/lib/types';

/** Name, placement, status and removal. Access is edited under Permisos. */
export function AgentSettings({ agent, groups }: { agent: AgentDTO; groups: AgentGroupDTO[] }) {
  const router = useRouter();
  const [name, setName] = useState(agent.name);
  const [description, setDescription] = useState(agent.description ?? '');
  const [capabilities, setCapabilities] = useState(agent.capabilities.join(', '));
  const [placement, setPlacement] = useState<AgentPlacement>({
    groupId: agent.groupId,
    platform: agent.platform ?? '',
    directAccess: agent.directAccess,
  });
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length === 0) {
      toast.error('El nombre es obligatorio');
      return;
    }

    setBusy(true);
    try {
      // `directAccess` is left out: this form must not undo a change made next door.
      await api.patch(`/api/agents/${agent.id}`, {
        name: name.trim(),
        description: description.trim() || null,
        groupId: placement.groupId,
        platform: placement.platform.trim() || null,
        capabilities: capabilities
          .split(',')
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      });
      toast.success('Agente actualizado');
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo actualizar');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(status: AgentDTO['status']) {
    try {
      await api.patch(`/api/agents/${agent.id}`, { status });
      toast.success(`Estado: ${AGENT_STATUS_META[status].label}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo cambiar el estado');
    }
  }

  async function deleteAgent() {
    try {
      await api.del(`/api/agents/${agent.id}`);
      toast.success('Agente eliminado');
      router.push('/agents');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo eliminar');
    }
  }

  return (
    <div className="space-y-3">
      <AgentPanel title="Estado" description="Archivar hace que la API rechace sus tokens.">
        <div className="p-3">
          <Select
            value={agent.status}
            onValueChange={(value) => void changeStatus(value as AgentDTO['status'])}
          >
            <SelectTrigger className="h-control w-full text-xs sm:w-48" aria-label="Estado del agente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(AGENT_STATUS_META) as AgentDTO['status'][]).map((status) => (
                <SelectItem key={status} value={status} className="text-xs">
                  {AGENT_STATUS_META[status].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </AgentPanel>

      <AgentPanel title="Datos del agente">
        <form onSubmit={save} className="space-y-3 p-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-agent-name">Nombre</Label>
            <Input
              id="edit-agent-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <AgentPlacementFields
            idPrefix="edit-agent"
            groups={groups}
            value={placement}
            onChange={setPlacement}
            showDirectAccess={false}
          />
          <div className="space-y-1.5">
            <Label htmlFor="edit-agent-description">Descripción</Label>
            <Textarea
              id="edit-agent-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-agent-capabilities">Capacidades</Label>
            <Input
              id="edit-agent-capabilities"
              value={capabilities}
              onChange={(event) => setCapabilities(event.target.value)}
            />
            <p className="text-2xs text-muted-foreground">Separadas por comas.</p>
          </div>
          <Button type="submit" size="sm" className="h-control text-xs" disabled={busy}>
            {busy && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            Guardar cambios
          </Button>
        </form>
      </AgentPanel>

      <AgentPanel title="Eliminar">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            Borra el agente con sus tokens, delegaciones y runs. No se puede deshacer.
          </p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="h-control gap-1.5 text-xs text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                Eliminar agente
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar «{agent.name}»?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se eliminan también sus tokens, sus delegaciones y el historial de runs. Los runs
                  quedan fuera de la actividad, pero las tareas que tenía asignadas no se tocan.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={() => void deleteAgent()}>Eliminar</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </AgentPanel>
    </div>
  );
}
