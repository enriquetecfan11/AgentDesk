/**
 * The Obsidian worker: the only process with the vaults mounted.
 *
 * Bundled into /app/obsidian-worker.mjs by the Docker build. Locally:
 *   node --conditions=react-server --import tsx scripts/obsidian-worker.ts
 */
import { setTimeout as sleep } from 'node:timers/promises';

import { getSql } from '@/lib/db/client';
import { recoverJobs } from '@/lib/obsidian/queue';
import { createDeps, tick, vaultPaths } from '@/lib/obsidian/worker';

/** Any constant: identifies "the Obsidian worker" among advisory locks. */
const LOCK_KEY = 4_206_017;

async function main() {
  if (process.getuid?.() === 0) throw new Error('El worker no se ejecuta como root');
  const deps = createDeps(vaultPaths(process.env));
  // Group-writable, so whatever synchronises the vault can still work on it.
  process.umask(0o002);

  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      stopping = true;
    });
  }

  // A second worker waits here: jobs never run twice at once.
  const connection = await getSql().reserve();
  while (!stopping) {
    const [row] = await connection`select pg_try_advisory_lock(${LOCK_KEY}) as locked`;
    if (row.locked) break;
    await sleep(5_000);
  }

  await recoverJobs();
  console.log('[obsidian] worker en marcha');

  const state = { lastScan: 0 };
  while (!stopping) {
    // Losing the lock connection ends the process; compose starts it again.
    await connection`select 1`;
    try {
      if (!(await tick(deps, state))) await sleep(2_000);
    } catch (error) {
      console.error('[obsidian]', error);
      await sleep(10_000);
    }
  }

  connection.release();
  await getSql().end();
}

main().catch((error) => {
  console.error('[obsidian]', error instanceof Error ? error.message : error);
  process.exit(1);
});
