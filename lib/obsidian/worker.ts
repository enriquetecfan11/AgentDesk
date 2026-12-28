import 'server-only';

import path from 'node:path';

import { eq } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { obsidianSettings, vaultProposals } from '@/lib/db/schema';
import { indexVaults } from '@/lib/vault/indexer';
import { runVaultJob, type VaultJob } from '@/lib/vault/ops';

import { adoptFile, exportNote, linkNote, resolveConflict, scanAll, scanFiles, syncNote, type Deps } from './engine';
import { claimJob, completeJob, failJob, type Job } from './queue';
import { dbStore } from './store';
import { Vault, VAULT_IDS, type VaultId } from './vault';

/** How long a file has to be quiet before an outside change is imported. */
const SETTLE_MS = 5_000;

export type VaultPaths = Record<VaultId, string>;

/** Refuses paths that would let one vault reach into the other. */
export function vaultPaths(env: Record<string, string | undefined>): VaultPaths {
  const main = env.OBSIDIAN_VAULT_PATH;
  const discarded = env.OBSIDIAN_DISCARDED_VAULT_PATH;
  if (!main || !discarded || !path.isAbsolute(main) || !path.isAbsolute(discarded)) {
    throw new Error('OBSIDIAN_VAULT_PATH y OBSIDIAN_DISCARDED_VAULT_PATH deben ser rutas absolutas');
  }

  const [a, b] = [path.resolve(main) + path.sep, path.resolve(discarded) + path.sep];
  if (a.startsWith(b) || b.startsWith(a)) {
    throw new Error('Los dos vaults no pueden ser el mismo ni estar uno dentro del otro');
  }
  return { main: path.resolve(main), discarded: path.resolve(discarded) };
}

export function createDeps(paths: VaultPaths, settleMs = SETTLE_MS): Deps {
  return {
    store: dbStore,
    vaults: { main: new Vault('main', paths.main), discarded: new Vault('discarded', paths.discarded) },
    settleMs,
  };
}

export async function getSettings() {
  await db.insert(obsidianSettings).values({ id: 1 }).onConflictDoNothing();
  const [row] = await db.select().from(obsidianSettings);
  return row;
}

async function heartbeat(deps: Deps): Promise<void> {
  const vaults: Record<string, { available: boolean }> = {};
  for (const id of VAULT_IDS) {
    vaults[id] = {
      available: await deps.vaults[id].root().then(
        () => true,
        () => false,
      ),
    };
  }
  await db
    .update(obsidianSettings)
    .set({ workerSeenAt: new Date(), workerInfo: { vaults } });
}

export async function runJob(deps: Deps, job: Job): Promise<void> {
  const payload = job.payload as never;
  switch (job.type) {
    case 'vault':
      return runVaultJob(deps, payload);
    case 'scan':
      await scanAll(deps);
      await indexVaults(deps.vaults);
      return;
    case 'sync':
      return syncNote(deps, job.noteId!);
    case 'export':
      return exportNote(deps, await scanFiles(deps), payload);
    case 'link':
      return linkNote(deps, payload);
    case 'adopt':
      return adoptFile(deps, payload);
    case 'resolve':
      return resolveConflict(deps, payload);
    default:
      throw new Error(`Trabajo desconocido: ${job.type}`);
  }
}

/** One turn of the loop. Returns whether there may be more work right away. */
export async function tick(deps: Deps, state: { lastScan: number }): Promise<boolean> {
  const settings = await getSettings();
  await heartbeat(deps);
  if (!settings.enabled) return false;

  const job = await claimJob();
  if (job) {
    try {
      await runJob(deps, job);
      await completeJob(job);
      // These write files without going through the index.
      if (job.type !== 'vault' && job.type !== 'scan') await indexVaults(deps.vaults);
    } catch (error) {
      const over = await failJob(job, error);
      const { proposalId } = job.payload as Partial<VaultJob>;
      if (over && proposalId) {
        await db
          .update(vaultProposals)
          .set({ status: 'failed', message: (error as Error).message })
          .where(eq(vaultProposals.id, proposalId));
      }
    }
    return true;
  }

  if (Date.now() - state.lastScan >= settings.scanIntervalSeconds * 1000) {
    state.lastScan = Date.now();
    await scanAll(deps);
    await indexVaults(deps.vaults);
  }
  return false;
}
