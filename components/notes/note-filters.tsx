'use client';

import { Settings2 } from 'lucide-react';

import { FilterSelect } from '@/components/notes/filter-select';
import { Button } from '@/components/ui/button';
import { NOTE_STATUSES, NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import type { AgentDTO, AgentGroupDTO, NoteOrganizationDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

export type Filters = {
  /** A state, `review` for the inbox, or everything. */
  view?: string;
  groupId?: string;
  authorId?: string;
  authorType?: string;
  folderId?: string;
  category?: string;
  tag?: string;
};

export function filterParams(filters: Filters, search: string): URLSearchParams {
  const { view, ...rest } = filters;
  const params = new URLSearchParams();
  if (view === 'review') params.set('review', '1');
  else if (view) params.set('status', view);
  for (const [key, value] of Object.entries(rest)) if (value) params.set(key, value);
  if (search.trim()) params.set('q', search.trim());
  return params;
}

/** States, the review inbox and every other filter. */
export function NoteFilters({
  filters,
  counts,
  organization,
  agents,
  groups,
  onChange,
  onOrganize,
}: {
  filters: Filters;
  counts: Record<string, number>;
  organization: NoteOrganizationDTO;
  agents: AgentDTO[];
  groups: AgentGroupDTO[];
  onChange: (filters: Filters) => void;
  onOrganize: () => void;
}) {
  const inbox = (counts.pending_review ?? 0) + (counts.in_review ?? 0);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const set = (key: keyof Filters) => (value: string | null) =>
    onChange({ ...filters, [key]: value ?? undefined });

  const views = [
    { value: undefined, label: 'Todas', count: total },
    { value: 'review', label: 'Por revisar', count: inbox },
    ...NOTE_STATUSES.map((status) => ({
      value: status as string,
      label: NOTE_STATUS_LABELS[status],
      count: counts[status] ?? 0,
    })),
  ];

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2 pb-3">
      <nav aria-label="Estados">
        <ul>
          {views.map((view) => (
            <li key={view.label}>
              <button
                type="button"
                aria-current={filters.view === view.value}
                onClick={() => onChange({ ...filters, view: view.value })}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs hover:bg-muted/50',
                  filters.view === view.value && 'bg-muted font-medium',
                )}
              >
                {view.label}
                <span
                  className={cn(
                    'tabular-nums text-muted-foreground',
                    view.value === 'review' &&
                      view.count > 0 &&
                      'rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground',
                  )}
                >
                  {view.count}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-2 border-t border-border pt-3">
        <FilterSelect
          label="Ecosistema"
          empty="Todos"
          value={filters.groupId}
          options={groups.map((group) => ({ value: group.id, label: group.name }))}
          onChange={set('groupId')}
        />
        <FilterSelect
          label="Agente"
          empty="Todos"
          value={filters.authorId}
          options={agents
            .filter((agent) => !filters.groupId || agent.groupId === filters.groupId)
            .map((agent) => ({ value: agent.id, label: agent.name }))}
          onChange={set('authorId')}
        />
        <FilterSelect
          label="Autoría"
          empty="Cualquiera"
          value={filters.authorType}
          options={[
            { value: 'human', label: 'Mías' },
            { value: 'agent', label: 'Agentes' },
            { value: 'system', label: 'Sistema' },
          ]}
          onChange={set('authorType')}
        />
        <FilterSelect
          label="Carpeta"
          empty="Todas"
          value={filters.folderId}
          options={organization.folders.map((folder) => ({ value: folder.id, label: folder.path }))}
          onChange={set('folderId')}
        />
        <FilterSelect
          label="Categoría"
          empty="Todas"
          value={filters.category}
          options={organization.categories.map((category) => ({
            value: category.slug,
            label: category.name,
          }))}
          onChange={set('category')}
        />
        <FilterSelect
          label="Etiqueta"
          empty="Todas"
          value={filters.tag}
          options={organization.tags.map((tag) => ({ value: tag.name, label: tag.name }))}
          onChange={set('tag')}
        />

        <div className="flex flex-wrap gap-1 pt-1">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => onChange({})}>
            Limpiar filtros
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" onClick={onOrganize}>
            <Settings2 className="size-3.5" />
            Organizar
          </Button>
        </div>
      </div>
    </div>
  );
}
