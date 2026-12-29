'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { AgentGroupDTO } from '@/lib/types';

/** Radix Select has no empty value, so "no group" needs a sentinel. */
const NO_GROUP = 'none';

export type AgentPlacement = {
  groupId: string | null;
  platform: string;
  directAccess: boolean;
};

/** Group, platform and direct access: shared by the create and edit dialogs. */
export function AgentPlacementFields({
  idPrefix,
  groups,
  value,
  onChange,
  showDirectAccess = true,
}: {
  idPrefix: string;
  groups: AgentGroupDTO[];
  value: AgentPlacement;
  onChange: (value: AgentPlacement) => void;
  /** The agent page edits access on its own tab. */
  showDirectAccess?: boolean;
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-group`}>Grupo</Label>
          <Select
            value={value.groupId ?? NO_GROUP}
            onValueChange={(next) =>
              onChange({ ...value, groupId: next === NO_GROUP ? null : next })
            }
          >
            <SelectTrigger id={`${idPrefix}-group`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_GROUP}>Sin grupo</SelectItem>
              {groups.map((group) => (
                <SelectItem key={group.id} value={group.id}>
                  {group.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-platform`}>Plataforma</Label>
          <Input
            id={`${idPrefix}-platform`}
            value={value.platform}
            onChange={(event) => onChange({ ...value, platform: event.target.value })}
            placeholder="p. ej. Mara OS"
            maxLength={60}
          />
        </div>
      </div>

      {showDirectAccess && (
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor={`${idPrefix}-direct`}>Acceso directo (MCP/API)</Label>
            <p className="text-[11px] text-muted-foreground">
              Sin él, el agente queda solo registrado y sus tokens no funcionan.
            </p>
          </div>
          <Switch
            id={`${idPrefix}-direct`}
            checked={value.directAccess}
            onCheckedChange={(directAccess) => onChange({ ...value, directAccess })}
          />
        </div>
      )}
    </>
  );
}
