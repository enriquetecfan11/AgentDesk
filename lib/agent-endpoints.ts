/**
 * The ways an agent can reach this installation: the LAN address and the
 * Tailscale one. The browser's own origin says nothing about what the agent's
 * machine can reach, so both are offered and the person picks.
 */
import { normalizeOrigin } from '@/lib/origins';

export type AgentRoute = 'lan' | 'tailscale' | 'current';

export type AgentEndpoint = { route: AgentRoute; url: string };

/** MagicDNS names, and the CGNAT / ULA ranges Tailscale assigns. */
function isTailscaleHost(host: string): boolean {
  if (host.endsWith('.ts.net') || host.startsWith('[fd7a:115c:a1e0:')) return true;
  const match = /^100\.(\d+)\.\d+\.\d+$/.exec(host);
  return match !== null && Number(match[1]) >= 64 && Number(match[1]) <= 127;
}

/** Private IPv4 ranges and mDNS names. Loopback is left out on purpose. */
function isLanHost(host: string): boolean {
  return /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host) || host.endsWith('.local');
}

export function agentEndpoints(options: {
  /** APP_LAN_URL and APP_TAILSCALE_URL: explicit, and they win. */
  lan?: string | null;
  tailscale?: string | null;
  /** APP_BASE_URL and APP_EXTRA_ORIGINS, classified when nothing is explicit. */
  known: string[];
  /** Origin of this request, the fallback when neither route can be told. */
  current: string;
}): AgentEndpoint[] {
  const origins = [options.current, ...options.known]
    .map(normalizeOrigin)
    .filter((origin): origin is string => origin !== null);
  const find = (test: (host: string) => boolean) =>
    origins.find((origin) => test(new URL(origin).hostname));

  const lan = normalizeOrigin(options.lan ?? '') ?? find(isLanHost);
  const tailscale = normalizeOrigin(options.tailscale ?? '') ?? find(isTailscaleHost);

  const endpoints: AgentEndpoint[] = [];
  if (lan) endpoints.push({ route: 'lan', url: lan });
  if (tailscale) endpoints.push({ route: 'tailscale', url: tailscale });
  return endpoints.length > 0 ? endpoints : [{ route: 'current', url: options.current }];
}
