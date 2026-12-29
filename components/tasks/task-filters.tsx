'use client';

import { ListFilter } from 'lucide-react';

import { ScopeChip } from '@/components/shared/scope-chip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export type TaskFilter = {
  label: string;
  value: string;
  /** The value that means «not filtering». */
  neutral: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

const isActive = (filter: TaskFilter) => filter.value !== filter.neutral;

/** One «Filtrar» button holding every filter, each in its own submenu. */
export function FilterMenu({ filters }: { filters: TaskFilter[] }) {
  const active = filters.filter(isActive);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-control-lg gap-1.5 text-xs sm:h-control">
          <ListFilter className="size-3.5" />
          Filtrar
          {active.length > 0 && (
            <span className="rounded-sm bg-muted px-1 tabular-nums">{active.length}</span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {filters.map((filter) => (
          <DropdownMenuSub key={filter.label}>
            <DropdownMenuSubTrigger className="text-xs">{filter.label}</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                <DropdownMenuRadioGroup value={filter.value} onValueChange={filter.onChange}>
                  {filter.options.map((option) => (
                    <DropdownMenuRadioItem
                      key={option.value}
                      value={option.value}
                      className="text-xs"
                    >
                      {option.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        ))}
        {active.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-xs"
              onSelect={() => active.forEach((filter) => filter.onChange(filter.neutral))}
            >
              Quitar filtros
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The filters in force, each one removable. Renders nothing without any. */
export function FilterChips({ filters }: { filters: TaskFilter[] }) {
  return filters.filter(isActive).map((filter) => (
    <ScopeChip
      key={filter.label}
      label={`${filter.label}: ${
        filter.options.find((option) => option.value === filter.value)?.label ?? '—'
      }`}
      onClear={() => filter.onChange(filter.neutral)}
    />
  ));
}
