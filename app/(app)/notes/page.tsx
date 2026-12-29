import { NotesWorkspace } from '@/components/notes/notes-workspace';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { listAgents } from '@/lib/domain/agents';
import { requireUser } from '@/lib/auth/session';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listOrganization } from '@/lib/domain/note-organization';
import { getNoteOverview } from '@/lib/domain/note-overview';
import { listNotesPage } from '@/lib/domain/notes';
import { listProjects } from '@/lib/domain/projects';

export const dynamic = 'force-dynamic';

/**
 * Notas: the knowledge hub. The first page comes with the document; filtering
 * and search are asked to the server from there on.
 */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ note?: string; nueva?: string }>;
}) {
  const { note, nueva } = await searchParams;
  const user = await requireUser();
  const [page, overview, organization, projects, agents, groups] = await Promise.all([
    listNotesPage(HUMAN_VIEWER),
    getNoteOverview(user.id),
    listOrganization(HUMAN_VIEWER),
    listProjects(),
    listAgents(),
    listAgentGroups(),
  ]);

  return (
    <div className="h-full">
      <NotesWorkspace
        initialPage={page}
        initialOverview={overview}
        initialOrganization={organization}
        projects={projects}
        agents={agents}
        groups={groups}
        initialNoteId={note}
        createOnOpen={nueva === '1'}
      />
    </div>
  );
}
