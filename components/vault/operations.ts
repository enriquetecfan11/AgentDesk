import { api } from '@/lib/api-client';
import type { VaultJobDTO } from '@/lib/vault/types';
import type { VaultOperation } from '@/lib/vault/schemas';

const WAIT_MS = 30_000;

/** Waits for the worker; throws with its message when it refuses. */
export async function waitForJob(jobId: string): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    const job = await api.get<VaultJobDTO>(`/api/vault/operations/${jobId}`);
    if (job.status === 'succeeded') return;
    if (job.status === 'failed') throw new Error(job.error ?? 'La operación ha fallado');
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error('El worker no responde: la operación queda en cola. Revisa Ajustes → Obsidian.');
}

export async function runOperation(operation: VaultOperation): Promise<void> {
  const { jobId } = await api.post<{ jobId: string }>('/api/vault/operations', operation);
  await waitForJob(jobId);
}
