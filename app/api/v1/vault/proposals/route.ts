import { json, parseJson, route } from '@/lib/api/http';
import { NOTE_READ_SCOPES, NOTE_WRITE_SCOPES } from '@/lib/agent-token';
import { requireAgent } from '@/lib/auth/agent';
import { agentViewer } from '@/lib/domain/note-access';
import { createProposal, listProposals } from '@/lib/domain/vault';
import { vaultProposalSchema } from '@/lib/vault/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/v1/vault/proposals — this agent's own proposals and their outcome. */
export async function GET(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, [...NOTE_READ_SCOPES, ...NOTE_WRITE_SCOPES]);
    return json({ proposals: await listProposals(agentViewer(actor)) });
  });
}

/** POST /api/v1/vault/proposals — asks a person to create or change a file. */
export async function POST(request: Request) {
  return route(async () => {
    const actor = await requireAgent(request, NOTE_WRITE_SCOPES);
    const input = await parseJson(request, vaultProposalSchema);
    return json(await createProposal(agentViewer(actor), input), { status: 202 });
  });
}
