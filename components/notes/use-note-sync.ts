'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { api } from '@/lib/api-client';
import type { NoteSyncDTO, VaultId } from '@/lib/obsidian/types';
import type { NoteDTO } from '@/lib/types';

const POLL_MS = 2500;

const fail = (error: unknown) =>
  toast.error(error instanceof Error ? error.message : 'No se pudo completar');

export type SyncDialog = VaultId | 'link' | 'compare' | null;

/**
 * The Obsidian side of the open note, shared by the review bar and the panel so
 * both show the same state and only one of them polls.
 */
export function useNoteSync(note: NoteDTO | null, onChanged: () => void) {
  const [loaded, setLoaded] = useState<{ id: string; data: NoteSyncDTO } | null>(null);
  const [dialog, setDialog] = useState<SyncDialog>(null);
  const id = note?.id ?? null;
  const url = `/api/notes/${id}/obsidian`;
  // The note whose queued job is being followed.
  const waiting = useRef<string | null>(null);
  const sync = loaded && loaded.id === id ? loaded.data : null;

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await api.get<NoteSyncDTO>(`/api/notes/${id}/obsidian`);
      setLoaded({ id, data });
    } catch {
      // What was shown stays as it was.
    }
  }, [id]);

  useEffect(() => void load(), [load, note?.revision]);
  useEffect(() => setDialog(null), [id]);

  const pending = sync?.jobs.some((job) => job.status === 'queued' || job.status === 'running');

  useEffect(() => {
    if (pending) {
      waiting.current = id;
      const timer = setInterval(() => void load(), POLL_MS);
      return () => clearInterval(timer);
    }
    if (sync && waiting.current === id) {
      waiting.current = null;
      onChanged();
    }
  }, [pending, sync, id, load, onChanged]);

  async function send(body: Record<string, unknown>) {
    try {
      await api.post(url, body);
      setDialog(null);
      // An export may have approved or discarded the note.
      if (body.action === 'export') onChanged();
      await load();
    } catch (error) {
      fail(error);
    }
  }

  async function unlink() {
    try {
      await api.del(url);
      await load();
    } catch (error) {
      fail(error);
    }
  }

  return { sync, pending: Boolean(pending), dialog, setDialog, send, unlink };
}

export type NoteSyncController = ReturnType<typeof useNoteSync>;
