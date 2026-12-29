import Link from 'next/link';

import { ActivityFeed } from '@/components/shared/activity-feed';
import { requireUser } from '@/lib/auth/session';
import { listActivity } from '@/lib/domain/activity';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/** Lo que hace un agente interesa distinto a lo que hace una persona. */
const ACTOR_FILTERS = [
  { value: 'all', label: 'Todo' },
  { value: 'human', label: 'Personas' },
  { value: 'agent', label: 'Agentes' },
] as const;

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ actor?: string }>;
}) {
  await requireUser();

  const { actor } = await searchParams;
  const selected = ACTOR_FILTERS.some((filter) => filter.value === actor) ? actor : 'all';

  const all = await listActivity(300);
  const entries = selected === 'all' ? all : all.filter((entry) => entry.actorType === selected);

  return (
    <div className="mx-auto max-w-3xl px-4 py-5">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <div>
          <h1 className="text-base font-semibold tracking-tight">Actividad</h1>
          <p className="text-xs text-muted-foreground">
            {selected === 'all' ? 'Todo el workspace' : ACTOR_FILTERS.find((f) => f.value === selected)?.label}
            {' · '}
            {entries.length} entradas
          </p>
        </div>

        <nav className="ml-auto flex items-center gap-1" aria-label="Filtrar por autor">
          {ACTOR_FILTERS.map((filter) => (
            <Link
              key={filter.value}
              href={filter.value === 'all' ? '/activity' : `/activity?actor=${filter.value}`}
              aria-current={selected === filter.value}
              className={cn(
                'rounded-md px-2 py-1 text-xs',
                selected === filter.value
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
              )}
            >
              {filter.label}
            </Link>
          ))}
        </nav>
      </header>

      {entries.length === 0 ? (
        <div className="grid place-items-center px-6 py-24 text-center">
          <div className="max-w-md space-y-2">
            <h2 className="text-base font-semibold tracking-tight">Todavía no hay actividad</h2>
            <p className="text-sm text-muted-foreground">
              Aquí se registra todo lo que pasa en el workspace: humanos y agentes en la misma
              cronología.
            </p>
          </div>
        </div>
      ) : (
        <ActivityFeed entries={entries} />
      )}
    </div>
  );
}
