import { VaultWorkspace } from '@/components/vault/vault-workspace';
import { listAgents } from '@/lib/domain/agents';

export const dynamic = 'force-dynamic';

/** Notas → Vaults: the Markdown files themselves. */
export default async function VaultPage({
  searchParams,
}: {
  searchParams: Promise<{ file?: string; view?: string; vault?: string }>;
}) {
  const { file, view, vault } = await searchParams;
  const agents = await listAgents();

  return (
    <div className="h-full">
      <VaultWorkspace
        agents={agents.map(({ id, name }) => ({ id, name }))}
        initialFileId={file ?? null}
        initialVault={vault === 'discarded' ? 'discarded' : 'main'}
        initialView={view === 'proposals' ? 'proposals' : 'file'}
      />
    </div>
  );
}
