import 'server-only';

import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listFavoriteIds } from '@/lib/domain/note-favorites';
import { countByStatus, countNotes, listNoteTitles } from '@/lib/domain/notes';
import { listSyncStatuses } from '@/lib/domain/obsidian';
import type { NoteOverviewDTO } from '@/lib/types';

/** How far back "Recientes" looks. */
const RECENT_DAYS = 7;

export const recentSince = () => new Date(Date.now() - RECENT_DAYS * 86_400_000);

/** What the knowledge hub shows whatever the list is filtered by. */
export async function getNoteOverview(userId: string): Promise<NoteOverviewDTO> {
  const [counts, titles, favorites, mine, recent, sync] = await Promise.all([
    countByStatus(HUMAN_VIEWER),
    listNoteTitles(HUMAN_VIEWER),
    listFavoriteIds(userId),
    countNotes(HUMAN_VIEWER, { authorType: 'human' }),
    countNotes(HUMAN_VIEWER, { updatedSince: recentSince() }),
    listSyncStatuses(),
  ]);

  return { counts, titles, favorites, mine, recent, sync };
}
