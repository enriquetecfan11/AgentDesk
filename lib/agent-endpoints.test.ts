import { describe, expect, it } from 'vitest';

import { agentEndpoints } from '@/lib/agent-endpoints';

const LAN = 'http://192.168.1.50:3000';
const TS = 'https://server.tail1234.ts.net:10000';

describe('agentEndpoints', () => {
  it('prefers the explicit addresses over the known origins', () => {
    expect(
      agentEndpoints({ lan: LAN, tailscale: TS, known: ['http://192.168.1.50:8080'], current: TS }),
    ).toEqual([
      { route: 'lan', url: LAN },
      { route: 'tailscale', url: TS },
    ]);
  });

  it('classifies the known origins when nothing is explicit', () => {
    expect(
      agentEndpoints({ known: [LAN, 'http://100.71.1.2:3000'], current: 'http://127.0.0.1:8080' }),
    ).toEqual([
      { route: 'lan', url: LAN },
      { route: 'tailscale', url: 'http://100.71.1.2:3000' },
    ]);
  });

  it('falls back to the current origin when neither can be told', () => {
    expect(agentEndpoints({ known: [], current: 'http://agentdesk:8080' })).toEqual([
      { route: 'current', url: 'http://agentdesk:8080' },
    ]);
  });

  it('does not take a public 100.x address for Tailscale', () => {
    expect(agentEndpoints({ known: [], current: 'http://100.200.1.2' })[0].route).toBe('current');
  });
});
