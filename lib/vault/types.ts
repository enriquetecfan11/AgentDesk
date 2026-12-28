/** Shapes the vault screens and APIs return. */
import type { VaultId } from '@/lib/obsidian/types';

export type VaultKind = 'note' | 'attachment' | 'folder';
export type Visibility = 'private' | 'shared' | 'workspace';

export type VaultEntryDTO = {
  id: string;
  vault: VaultId;
  path: string;
  kind: VaultKind;
  title: string;
  size: number;
  tags: string[];
  problem: string | null;
  visibility: Visibility;
  updatedAt: string;
};

export type VaultFileDTO = VaultEntryDTO & {
  content: string;
  /** Send it back as `baseHash` to write on top of this content. */
  hash: string;
  frontmatter: Record<string, string | string[]>;
  links: { target: string; id: string | null; kind: VaultKind | null }[];
  backlinks: { id: string; path: string; title: string }[];
  /** The AgentDesk note synchronised with this file. People only. */
  note: { noteId: string; title: string; state: string } | null;
  shares: { agentId: string; canWrite: boolean }[];
};

export type VaultVersionDTO = {
  number: number;
  path: string;
  content: string;
  hash: string;
  author: string;
  createdAt: string;
};

export type VaultJobDTO = {
  id: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  error: string | null;
};

export type VaultProposalDTO = {
  id: string;
  agentId: string;
  agentName: string;
  action: 'create' | 'update';
  vault: VaultId;
  path: string;
  fileId: string | null;
  content: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'applied' | 'failed';
  message: string | null;
  decidedBy: string | null;
  createdAt: string;
  /** For a person deciding an update: the content as indexed now. */
  current?: string | null;
};
