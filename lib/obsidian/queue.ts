import 'server-only';

import { and, asc, eq, lte, sql } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { obsidianJobs } from '@/lib/db/schema';
import { DomainError } from '@/lib/domain/errors';

import { SyncError } from './paths';
import { writeLog } from './store';

export type JobType = 'scan' | 'sync' | 'export' | 'link' | 'adopt' | 'resolve' | 'vault';
export type Job = typeof obsidianJobs.$inferSelect;

export const MAX_ATTEMPTS = 5;

/** Queues work. Asking twice for something still pending returns the same job. */
export async function enqueue(
  type: JobType,
  noteId: string | null,
  payload: Record<string, unknown>,
  requestedBy: string,
  dedupe: unknown = payload,
): Promise<string> {
  const dedupeKey = JSON.stringify([type, noteId, dedupe]);
  const [created] = await db
    .insert(obsidianJobs)
    .values({ type, noteId, payload, requestedBy, dedupeKey })
    .onConflictDoNothing()
    .returning({ id: obsidianJobs.id });
  if (created) return created.id;

  const [pending] = await db
    .select({ id: obsidianJobs.id })
    .from(obsidianJobs)
    .where(
      and(
        eq(obsidianJobs.dedupeKey, dedupeKey),
        sql`${obsidianJobs.status} in ('queued', 'running')`,
      ),
    );
  // It finished between the two statements: queue it again.
  return pending ? pending.id : enqueue(type, noteId, payload, requestedBy, dedupe);
}

/**
 * After a restart, whatever was running never finished. Only the worker that
 * holds the lock calls this, so no one else can be running it.
 */
export async function recoverJobs(): Promise<void> {
  await db
    .update(obsidianJobs)
    .set({ status: 'queued', runAfter: new Date(), updatedAt: new Date() })
    .where(eq(obsidianJobs.status, 'running'));
}

export async function claimJob(): Promise<Job | null> {
  return db.transaction(async (tx) => {
    const [next] = await tx
      .select({ id: obsidianJobs.id })
      .from(obsidianJobs)
      .where(and(eq(obsidianJobs.status, 'queued'), lte(obsidianJobs.runAfter, sql`now()`)))
      .orderBy(asc(obsidianJobs.createdAt))
      .limit(1)
      .for('update', { skipLocked: true });
    if (!next) return null;

    const [job] = await tx
      .update(obsidianJobs)
      .set({ status: 'running', attempts: sql`${obsidianJobs.attempts} + 1`, updatedAt: new Date() })
      .where(eq(obsidianJobs.id, next.id))
      .returning();
    return job;
  });
}

/** Seconds before the next try: 5, 10, 20, 40. */
export const backoffSeconds = (attempts: number) => 5 * 2 ** (attempts - 1);

/** A refusal will not change by repeating it; anything else might. */
export const isPermanent = (error: unknown) =>
  (error instanceof SyncError && error.code !== 'unavailable') || error instanceof DomainError;

const withoutContent = sql`${obsidianJobs.payload} - 'content'`;

export async function completeJob(job: Job): Promise<void> {
  await db
    .update(obsidianJobs)
    // A file's text is not kept in the queue once the job is over.
    .set({ status: 'succeeded', error: null, payload: withoutContent, updatedAt: new Date() })
    .where(eq(obsidianJobs.id, job.id));
}

/** Returns whether the job is over for good. */
export async function failJob(job: Job, error: unknown): Promise<boolean> {
  const message = error instanceof Error ? error.message : String(error);
  const retry = !isPermanent(error) && job.attempts < MAX_ATTEMPTS;

  await db
    .update(obsidianJobs)
    .set({
      status: retry ? 'queued' : 'failed',
      error: message,
      ...(retry ? {} : { payload: withoutContent }),
      runAfter: new Date(Date.now() + backoffSeconds(job.attempts) * 1000),
      updatedAt: new Date(),
    })
    .where(eq(obsidianJobs.id, job.id));

  if (!retry) {
    await writeLog({ level: 'error', action: job.type, noteId: job.noteId, message });
  }
  return !retry;
}
