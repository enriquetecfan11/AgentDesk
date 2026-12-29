'use client';

import { Loader2, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Segmented } from '@/components/shared/segmented';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RUN_LOG_LEVELS, RUN_LOG_LEVEL_META } from '@/lib/constants';
import type { RunLogDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const ALL = 'all';

export function RunLogs({
  logs,
  total,
  live,
  visible,
}: {
  logs: RunLogDTO[];
  /** Lines the server counted, which can be more than the ones it sent. */
  total: number;
  live: boolean;
  /** Whether the tab is showing: a hidden list cannot be scrolled. */
  visible: boolean;
}) {
  const [follow, setFollow] = useState(true);
  const [level, setLevel] = useState(ALL);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);

  const needle = query.trim().toLowerCase();
  const shown = logs.filter(
    (log) =>
      (level === ALL || log.level === level) &&
      (!needle || log.message.toLowerCase().includes(needle)),
  );

  // Scrolls the list only, never the page.
  useEffect(() => {
    if (follow && visible && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [logs.length, follow, visible]);

  return (
    <section className="overflow-hidden rounded-md border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar en los logs…"
            aria-label="Buscar en los logs"
            className="h-8 pl-7 text-xs"
          />
        </div>
        <Segmented
          label="Filtrar por nivel"
          value={level}
          onChange={setLevel}
          options={[
            { value: ALL, label: 'Todos' },
            ...RUN_LOG_LEVELS.map((value) => ({
              value,
              label: RUN_LOG_LEVEL_META[value].label,
              count: logs.filter((log) => log.level === value).length,
            })),
          ]}
        />
        <div className="flex items-center gap-2">
          <Checkbox
            id="follow-logs"
            checked={follow}
            onCheckedChange={(checked) => setFollow(checked === true)}
          />
          <Label htmlFor="follow-logs" className="text-[11px] font-normal text-muted-foreground">
            Seguir
          </Label>
        </div>
      </div>

      <div ref={list} className="max-h-[60vh] overflow-y-auto bg-muted/20 px-3 py-2">
        {shown.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {logs.length > 0 ? (
              'Ninguna línea coincide.'
            ) : live ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin" />
                Esperando las primeras líneas…
              </span>
            ) : (
              'Este run no dejó logs.'
            )}
          </p>
        ) : (
          <ol className="space-y-0.5">
            {shown.map((log) => (
              <li key={log.id} className="flex items-baseline gap-2 text-[11px] leading-relaxed">
                <time dateTime={log.createdAt} className="shrink-0 font-mono text-muted-foreground/70">
                  {log.createdAt.slice(11, 19)}
                </time>
                <span className={cn('w-10 shrink-0 font-mono', RUN_LOG_LEVEL_META[log.level].text)}>
                  {log.level}
                </span>
                <span className="min-w-0 whitespace-pre-wrap break-words font-mono">
                  {log.message}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <p className="border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
        {shown.length} de {logs.length} líneas · horas en UTC
        {total > logs.length && ` · el run tiene ${total}; aquí se cargan las primeras`}
      </p>
    </section>
  );
}
