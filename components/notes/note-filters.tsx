'use client';

import { ListFilter } from 'lucide-react';

import { FilterSelect } from '@/components/notes/filter-select';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NOTE_STATUSES, NOTE_STATUS_LABELS } from '@/lib/notes/lifecycle';
import type {
  AgentDTO,
  AgentGroupDTO,
  NoteOrganizationDTO,
  NoteOverviewDTO,
} from '@/lib/types';

export type Filters = {
  /** A lifecycle state or `review` for the inbox. */
  view?: string;
  collection?: 'mine' | 'recent' | 'favorite';
  groupId?: string;
  authorId?: string;
  authorType?: string;
  folderId?: string;
  category?: string;
  tag?: string;
};

export function filterParams(filters: Filters, search: string, sort = ''): URLSearchParams {
  const { view, collection, ...rest } = filters;
  const params = new URLSearchParams();
  if (view === 'review') params.set('review', '1');
  else if (view) params.set('status', view);
  for (const [key, value] of Object.entries(rest)) if (value) params.set(key, value);
  if (collection === 'mine') params.set('authorType', 'human');
  if (collection === 'recent') params.set('recent', '1');
  if (collection === 'favorite') params.set('favorite', '1');
  if (search.trim()) params.set('q', search.trim());
  if (sort) params.set('sort', sort);
  return params;
}

/** The refinements that apply on top of what the explorer selected. */
export function FilterMenu({
  filters,
  organization,
  agents,
  groups,
  overview,
  onChange,
}: {
  filters: Filters;
  organization: NoteOrganizationDTO;
  agents: AgentDTO[];
  groups: AgentGroupDTO[];
  /** For the counts next to each collection and state. */
  overview: NoteOverviewDTO;
  onChange: (filters: Filters) => void;
}) {
  const active = Object.values(filters).filter(Boolean).length;
  const set = (key: keyof Filters) => (value: string | null) =>
    onChange({ ...filters, [key]: value ?? undefined });

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-control shrink-0"
          aria-label={active ? `Filtros (${active} activos)` : 'Filtros'}
          title="Filtros"
        >
          <ListFilter className="size-4" />
          {active > 0 && (
            <span className="absolute -right-0.5 -top-0.5 rounded-full bg-accent px-1 text-3xs leading-4 text-accent-foreground">
              {active}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[70vh] w-64 space-y-2 overflow-y-auto p-3"
      >
        <FilterSelect
          label="Colección"
          empty="Todas las notas"
          value={filters.collection}
          options={[
            { value: 'mine', label: `Mis notas (${overview.mine})` },
            { value: 'recent', label: `Recientes, 7 días (${overview.recent})` },
            { value: 'favorite', label: `Favoritas (${overview.favorites.length})` },
          ]}
          onChange={set('collection')}
        />
        <FilterSelect
          label="Estado"
          empty="Todos"
          value={filters.view}
          options={[
            { value: 'review', label: 'Por revisar' },
            ...NOTE_STATUSES.map((status) => ({
              value: status,
              label: `${NOTE_STATUS_LABELS[status]} (${overview.counts[status] ?? 0})`,
            })),
          ]}
          onChange={set('view')}
        />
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
        <Button
          size="sm"
          variant="ghost"
          className="h-control-sm px-2 text-2xs"
          disabled={active === 0}
          onClick={() => onChange({})}
        >
          Limpiar filtros
        </Button>
      </PopoverContent>
    </Popover>
  );
}
