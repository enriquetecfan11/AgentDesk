import { addDays } from 'date-fns';

import { HomePanels } from '@/components/home/home-panels';
import { HomeView } from '@/components/home/home-view';
import { requireUser } from '@/lib/auth/session';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { formatDateOnly, todayIso } from '@/lib/dates';
import { listActivity } from '@/lib/domain/activity';
import { listAgents } from '@/lib/domain/agents';
import { listApprovals } from '@/lib/domain/approvals';
import { listLabels } from '@/lib/domain/labels';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { countByStatus, listNotes, listNoteTitles } from '@/lib/domain/notes';
import { listSyncStatuses } from '@/lib/domain/obsidian';
import { listProjects } from '@/lib/domain/projects';
import { listRuns } from '@/lib/domain/runs';
import { listTasks } from '@/lib/domain/tasks';
import { listProposals } from '@/lib/domain/vault';

export const dynamic = 'force-dynamic';

/** The most rows a panel of «Requiere atención» can ever show. */
const PANEL_ROWS = 9;

/**
 * Inicio: what needs attention now — the day's tasks, what comes next, the
 * Inbox, what requires a person and what the agents are doing, laid out to be
 * read on one screen.
 *
 * Every block is a short cut of a screen that already exists and links to it.
 * The live channel refreshes this page like any other.
 */
export default async function HomePage() {
  await requireUser();
  const today = todayIso();
  const tomorrow = formatDateOnly(addDays(new Date(), 1));

  const [
    due,
    upcoming,
    done,
    inbox,
    projects,
    labels,
    approvals,
    proposals,
    noteCounts,
    notes,
    syncStatuses,
    agents,
    activeRuns,
    failedRuns,
    finishedRuns,
    activity,
  ] = await Promise.all([
    listTasks({ statuses: OPEN_TASK_STATUSES, dueOnOrBefore: today, orderBy: 'dueDate' }),
    // Asked apart, so a long backlog of overdue work never crowds out what comes next.
    listTasks({ statuses: OPEN_TASK_STATUSES, dueOnOrAfter: tomorrow, orderBy: 'dueDate' }),
    // The default page is cut by due date, which would drop the recent ones.
    listTasks({ dueOnOrBefore: today, statuses: ['done'], limit: 10_000 }),
    listTasks({ inboxOnly: true, statuses: OPEN_TASK_STATUSES, orderBy: 'created' }),
    listProjects(),
    listLabels(),
    listApprovals({ statuses: ['pending'], limit: 200 }),
    listProposals(HUMAN_VIEWER),
    countByStatus(HUMAN_VIEWER),
    listNotes(HUMAN_VIEWER, { review: true, limit: PANEL_ROWS }),
    listSyncStatuses(),
    listAgents(),
    listRuns({ statuses: ['queued', 'running'], limit: 50 }),
    listRuns({ statuses: ['failed'], limit: 6 }),
    listRuns({ statuses: ['succeeded', 'cancelled'], limit: 6 }),
    listActivity(10),
  ]);

  const doneToday = done.filter(
    (task) => task.completedAt !== null && formatDateOnly(new Date(task.completedAt)) === today,
  );
  const notesToReview = (noteCounts.pending_review ?? 0) + (noteCounts.in_review ?? 0);
  const pendingProposals = proposals.filter((proposal) => proposal.status === 'pending');

  // Titles are only needed when some linked note is in conflict.
  const conflictIds = new Set(
    Object.entries(syncStatuses)
      .filter(([, status]) => status === 'conflict')
      .map(([id]) => id),
  );
  const conflicts =
    conflictIds.size > 0
      ? (await listNoteTitles(HUMAN_VIEWER)).filter((note) => conflictIds.has(note.id))
      : [];

  return (
    <HomeView
      initialTasks={[...due, ...upcoming, ...doneToday, ...inbox]}
      projects={projects}
      labels={labels}
      attentionCount={
        approvals.length + pendingProposals.length + notesToReview + conflicts.length
      }
      activeRunCount={activeRuns.length}
      panels={
        <HomePanels
          approvals={approvals}
          proposals={pendingProposals}
          notes={notes}
          noteCount={notesToReview}
          conflicts={conflicts}
          agents={agents}
          activeRuns={activeRuns}
          failedRuns={failedRuns}
          finishedRuns={finishedRuns}
          activity={activity}
        />
      }
    />
  );
}
