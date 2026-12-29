'use client';

import { Check, Copy, Globe, Router, Waypoints } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import type { AgentEndpoint, AgentRoute } from '@/lib/agent-endpoints';
import { copyText } from '@/lib/clipboard';
import { cn } from '@/lib/utils';

export const ROUTE_META: Record<AgentRoute, { label: string; hint: string; icon: typeof Router }> = {
  lan: { label: 'Red local', hint: 'El agente está en la misma red que el servidor.', icon: Router },
  tailscale: {
    label: 'Tailscale',
    hint: 'Desde cualquier sitio; la máquina del agente tiene que estar en tu tailnet.',
    icon: Waypoints,
  },
  current: { label: 'Dirección actual', hint: 'La misma por la que has entrado.', icon: Globe },
};

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        const ok = await copyText(value);
        setCopied(ok);
        if (ok) setTimeout(() => setCopied(false), 1500);
        toast[ok ? 'success' : 'error'](ok ? 'Copiado' : 'No se pudo copiar');
      }}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export function CodeBlock({ title, code }: { title: ReactNode; code: string }) {
  return (
    <figure className="min-w-0 overflow-hidden rounded-md border border-border bg-muted/30">
      <figcaption className="flex items-center justify-between gap-2 border-b border-border py-0.5 pl-3 pr-1 text-[11px] text-muted-foreground">
        <span className="min-w-0 truncate">{title}</span>
        <CopyButton value={code} label="Copiar bloque" />
      </figcaption>
      <pre className="max-h-64 overflow-auto p-3 text-[11px] leading-relaxed">
        <code className="font-mono">{code}</code>
      </pre>
    </figure>
  );
}

/** One card per way in. Picking one rewrites every snippet below. */
export function RoutePicker({
  endpoints,
  value,
  onChange,
}: {
  endpoints: AgentEndpoint[];
  value: AgentRoute;
  onChange: (route: AgentRoute) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Vía de conexión"
      className={cn('grid gap-2', endpoints.length > 1 && 'sm:grid-cols-2')}
    >
      {endpoints.map(({ route, url }) => {
        const { label, hint, icon: Icon } = ROUTE_META[route];
        const selected = route === value;

        return (
          <div
            key={route}
            className={cn(
              'flex min-w-0 flex-col rounded-md border transition-colors',
              selected ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40',
            )}
          >
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(route)}
              className="flex flex-1 items-start gap-2.5 rounded-t-md p-3 text-left"
            >
              <Icon
                className={cn('mt-0.5 size-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden
              />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium">{label}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{hint}</span>
              </span>
              <span
                aria-hidden
                className={cn(
                  'mt-0.5 size-3.5 shrink-0 rounded-full border',
                  selected ? 'border-4 border-primary' : 'border-border',
                )}
              />
            </button>
            <div className="flex items-center gap-1 border-t border-border py-0.5 pl-3 pr-1">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px]">{url}</code>
              <CopyButton value={url} label={`Copiar dirección de ${label}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function mcpConfigFor(baseUrl: string, token: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        agentdesk: {
          type: 'streamable-http',
          url: `${baseUrl}/api/mcp`,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  );
}
