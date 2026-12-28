/** Shapes the screens receive. */
export type VaultId = 'main' | 'discarded';

export const VAULT_LABELS: Record<VaultId, string> = {
  main: 'Principal',
  discarded: 'Descartes',
};

export type SyncStatus =
  | 'unlinked'
  | 'synced'
  | 'pending'
  | 'conflict'
  | 'missing'
  | 'duplicate'
  | 'error';

export const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  unlinked: 'Sin vincular',
  synced: 'Sincronizada',
  pending: 'Cambios sin exportar',
  conflict: 'En conflicto',
  missing: 'Archivo desaparecido',
  duplicate: 'Identificador duplicado',
  error: 'Con errores',
};

export type JobDTO = {
  id: string;
  type: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  attempts: number;
  error: string | null;
  createdAt: string;
};

export type LogDTO = {
  id: string;
  level: 'info' | 'error';
  action: string;
  message: string;
  noteId: string | null;
  vault: VaultId | null;
  path: string | null;
  createdAt: string;
};

export type NoteSyncDTO = {
  enabled: boolean;
  workerOnline: boolean;
  status: SyncStatus;
  link: {
    vault: VaultId;
    path: string;
    syncedVersion: number;
    syncedHash: string;
    syncedAt: string | null;
    message: string | null;
    externalHash: string | null;
    externalContent: string | null;
  } | null;
  suggestions: Record<VaultId, string>;
  jobs: JobDTO[];
  log: LogDTO[];
};

export type RuleDTO = {
  id: string;
  vault: VaultId;
  directory: string;
  folderId: string | null;
  categoryId: string | null;
  tagId: string | null;
};

export type ObsidianOverviewDTO = {
  settings: {
    enabled: boolean;
    scanIntervalSeconds: number;
    mainDefaultDir: string;
    discardedDefaultDir: string;
  };
  worker: { online: boolean; seenAt: string | null; vaults: Record<VaultId, boolean | null> };
  rules: RuleDTO[];
  issues: { noteId: string; title: string; status: SyncStatus; message: string | null }[];
  jobs: JobDTO[];
  log: LogDTO[];
};
