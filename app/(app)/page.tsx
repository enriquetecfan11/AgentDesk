import { addDays } from 'date-fns';

import { HomeSidebar } from '@/components/home/home-sidebar';
import { HomeView } from '@/components/home/home-view';
import { requireUser } from '@/lib/auth/session';
import { OPEN_TASK_STATUSES } from '@/lib/constants';
import { formatDateOnly, todayIso } from '@/lib/dates';
import { listActivity } from '@/lib/domain/activity';
import { listAgents } from '@/lib/domain/agents';
import { listApprovals } from '@/lib/domain/approvals';
import { listLabels } from '@/lib/domain/labels';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { countByStatus } from '@/lib/domain/notes';
import { listProjects } from '@/lib/domain/projects';
import { listRuns } from '@/lib/domain/runs';
import { listTasks } from '@/lib/domain/tasks';
import { countPendingProposals } from '@/lib/domain/vault';

export const dynamic = 'force-dynamic';

/**
 * Inicio: what needs attention now — the day's tasks, what comes next, the
 * Inbox, the decisions waiting on a person and what the agents are doing.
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
    countPendingProposals(),
    countByStatus(HUMAN_VIEWER),
    listAgents(),
    listRuns({ statuses: ['queued', 'running'], limit: 50 }),
    listRuns({ statuses: ['failed'], limit: 5 }),
    listRuns({ statuses: ['succeeded', 'cancelled'], limit: 5 }),
    listActivity(8),
  ]);

  const doneToday = done.filter(
    (task) => task.completedAt !== null && formatDateOnly(new Date(task.completedAt)) === today,
  );
  const notesToReview = (noteCounts.pending_review ?? 0) + (noteCounts.in_review ?? 0);

  return (
    <HomeView
      initialTasks={[...due, ...upcoming, ...doneToday, ...inbox]}
      projects={projects}
      labels={labels}
      decisionCount={approvals.length + proposals + notesToReview}
      activeRunCount={activeRuns.length}
      sidebar={
        <HomeSidebar
          approvals={approvals}
          proposals={proposals}
          notesToReview={notesToReview}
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
