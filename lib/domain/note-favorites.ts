import 'server-only';

import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db/client';
import { noteFavorites } from '@/lib/db/schema';

export async function listFavoriteIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ noteId: noteFavorites.noteId })
    .from(noteFavorites)
    .where(eq(noteFavorites.userId, userId));

  return rows.map((row) => row.noteId);
}

/** Starring changes neither the note's revision nor its modification date. */
export async function setFavorite(userId: string, noteId: string, favorite: boolean): Promise<void> {
  if (favorite) {
    await db.insert(noteFavorites).values({ userId, noteId }).onConflictDoNothing();
  } else {
    await db
      .delete(noteFavorites)
      .where(and(eq(noteFavorites.userId, userId), eq(noteFavorites.noteId, noteId)));
  }
}
