import {
  Bot,
  CircleDot,
  FileText,
  FolderKanban,
  ListChecks,
  LogIn,
  NotebookPen,
  PlayCircle,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  UserRound,
} from 'lucide-react';

import { formatRelative } from '@/lib/dates';
import type { ActivityDTO } from '@/lib/types';
import { cn } from '@/lib/utils';

const ACTION_LABELS: Record<string, string> = {
  'user.created': 'creó la cuenta',
  'user.signed_in': 'inició sesión',
  'project.created': 'creó el proyecto',
  'project.updated': 'actualizó el proyecto',
  'project.deleted': 'eliminó el proyecto',
  'task.created': 'creó la tarea',
  'task.updated': 'actualizó la tarea',
  'task.status_changed': 'cambió el estado de',
  'task.recurred': 'reprogramó la tarea',
  'task.deleted': 'eliminó la tarea',
  'task.comment': 'comentó en la tarea',
  'task.claimed': 'tomó la tarea',
  'task.completed': 'cerró la tarea',
  'task.failed': 'no pudo terminar la tarea',
  'task.lease_expired': 'soltó por caducidad el lease de',
  'task.autonomy_changed': 'cambió la autonomía de',
  'agent.notice': 'actuó con aviso en',
  'approval.requested': 'pidió permiso para',
  'approval.approved': 'aprobó',
  'approval.rejected': 'rechazó',
  'approval.expired': 'dejó caducar',
  'approval.cancelled': 'canceló la petición',
  'label.created': 'creó la etiqueta',
  'note.access_changed': 'cambió el acceso a una nota',
  'note.submit': 'envió a revisión la nota',
  'note.start_review': 'empezó a revisar la nota',
  'note.approve': 'aprobó la nota',
  'note.request_changes': 'pidió cambios en la nota',
  'note.archive': 'archivó la nota',
  'note.discard': 'descartó la nota',
  'note.restore': 'restauró la nota',
  'note.commented': 'comentó la nota',
  'note.created': 'escribió la nota',
  'note.updated': 'actualizó la nota',
  'note.renamed': 'renombró la nota',
  'note.deleted': 'eliminó la nota',
  'note.imported': 'importó notas',
  'agent_group.created': 'creó el grupo',
  'agent_group.updated': 'modificó el grupo',
  'agent_group.deleted': 'eliminó el grupo',
  'agent.created': 'creó el agente',
  'agent.updated': 'actualizó el agente',
  'agent.deleted': 'eliminó el agente',
  'agent.token_created': 'emitió un token para',
  'agent.token_revoked': 'revocó un token de',
  'agent.token_deleted': 'borró un token de',
  'delegation.created': 'delegó en un agente:',
  'delegation.approved': 'aprobó la delegación',
  'delegation.accepted': 'aceptó la delegación',
  'delegation.in_progress': 'empezó la delegación',
  'delegation.completed': 'completó la delegación',
  'delegation.failed': 'falló la delegación',
  'delegation.rejected': 'rechazó la delegación',
  'delegation.cancelled': 'canceló la delegación',
  'run.started': 'abrió un run',
  'run.queued': 'encoló un run',
  'run.running': 'puso en marcha un run',
  'run.succeeded': 'terminó un run',
  'run.failed': 'falló un run',
  'run.cancelled': 'canceló un run',
  'artifact.created': 'adjuntó un artefacto',
};

function iconFor(entry: ActivityDTO) {
  if (entry.action.startsWith('project.')) return FolderKanban;
  if (entry.action.startsWith('task.')) return ListChecks;
  if (entry.action.startsWith('label.')) return Tag;
  if (entry.action.startsWith('note.')) return NotebookPen;
  // Before the `agent.` family: the exact match has to win over the prefix.
  if (entry.action === 'agent.notice') return ShieldCheck;
  if (entry.action.startsWith('agent.')) return Bot;
  if (entry.action.startsWith('delegation.')) return Send;
  if (entry.action.startsWith('approval.')) return ShieldCheck;
  if (entry.action.startsWith('run.')) return PlayCircle;
  if (entry.action.startsWith('artifact.')) return FileText;
  if (entry.action === 'user.signed_in') return LogIn;
  if (entry.action === 'user.created') return UserRound;
  return CircleDot;
}

function detailFor(entry: ActivityDTO): string | null {
  const meta = entry.meta ?? {};
  const title = typeof meta.title === 'string' ? meta.title : null;
  const name = typeof meta.name === 'string' ? meta.name : null;
  const body = typeof meta.body === 'string' ? meta.body : null;

  if (entry.action === 'task.deleted' || entry.action === 'project.deleted') return null;
  if (entry.action === 'task.comment') return body ? truncate(body, 90) : null;
  if (entry.action.startsWith('task.')) return title;
  if (entry.action.startsWith('project.') || entry.action.startsWith('label.')) return name;
  if (entry.action.startsWith('note.')) return title;
  if (entry.action === 'agent.notice') return title;
  if (entry.action.startsWith('agent.')) return name;
  if (entry.action.startsWith('delegation.')) return title;
  if (entry.action.startsWith('approval.')) return title;
  if (entry.action.startsWith('run.')) return title;
  if (entry.action.startsWith('artifact.')) return name;
  return null;
}

function truncate(value: string, max: number): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** The timeline of Actividad, also used by the tab of each project. */
export function ActivityFeed({ entries }: { entries: ActivityDTO[] }) {
  return (
    <ol className="space-y-0">
      {entries.map((entry, index) => {
        const Icon = iconFor(entry);
        const detail = detailFor(entry);
        const label = ACTION_LABELS[entry.action] ?? entry.action;

        return (
          <li key={entry.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full border bg-card',
                  entry.actorType === 'agent' ? 'border-accent/40' : 'border-border',
                )}
              >
                <Icon className="size-3.5 text-muted-foreground" />
              </span>
              {index < entries.length - 1 && <span className="w-px flex-1 bg-border" />}
            </div>

            <div className="min-w-0 flex-1 pb-5 pt-0.5">
              <p className="break-words text-sm">
                <span className="font-medium">{entry.actorName}</span>{' '}
                <span className="text-muted-foreground">{label}</span>
                {detail && <span className="text-muted-foreground"> «{detail}»</span>}
              </p>
              <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                <time dateTime={entry.createdAt}>{formatRelative(entry.createdAt)}</time>
                {entry.actorType === 'agent' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-0.5">
                    <Bot className="size-3" />
                    agente
                  </span>
                )}
                {entry.action === 'task.deleted' && <Trash2 className="size-3" aria-hidden />}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The same entries at one line each, for a summary panel. */
export function ActivityLines({
  entries,
  itemClassName,
}: {
  entries: ActivityDTO[];
  itemClassName?: (index: number) => string | undefined;
}) {
  return (
    <ol>
      {entries.map((entry, index) => {
        const Icon = iconFor(entry);
        const detail = detailFor(entry);
        const label = ACTION_LABELS[entry.action] ?? entry.action;

        return (
          <li
            key={entry.id}
            className={cn('flex h-7 items-center gap-2 px-3 text-xs', itemClassName?.(index))}
          >
            <Icon
              className={cn(
                'size-3.5 shrink-0',
                entry.actorType === 'agent' ? 'text-accent' : 'text-muted-foreground',
              )}
              aria-hidden
            />
            <p
              className="min-w-0 flex-1 truncate"
              title={`${entry.actorName} ${label}${detail ? ` «${detail}»` : ''}`}
            >
              <span className="font-medium">{entry.actorName}</span>{' '}
              <span className="text-muted-foreground">
                {label}
                {detail && ` «${detail}»`}
              </span>
            </p>
            <time dateTime={entry.createdAt} className="shrink-0 text-[11px] text-muted-foreground">
              {formatRelative(entry.createdAt)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
