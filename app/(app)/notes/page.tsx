import { NotesWorkspace } from '@/components/notes/notes-workspace';
import { listAgentGroups } from '@/lib/domain/agent-groups';
import { listAgents } from '@/lib/domain/agents';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listOrganization } from '@/lib/domain/note-organization';
import { countByStatus, listNotesPage, listNoteTitles } from '@/lib/domain/notes';
import { listProjects } from '@/lib/domain/projects';

export const dynamic = 'force-dynamic';

/**
 * Notas: the knowledge hub. The first page comes with the document; filtering
 * and search are asked to the server from there on.
 */
export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ note?: string }>;
}) {
  const { note } = await searchParams;
  const [page, counts, titles, organization, projects, agents, groups] = await Promise.all([
    listNotesPage(HUMAN_VIEWER),
    countByStatus(HUMAN_VIEWER),
    listNoteTitles(HUMAN_VIEWER),
    listOrganization(HUMAN_VIEWER),
    listProjects(),
    listAgents(),
    listAgentGroups(),
  ]);

  return (
    <div className="h-full">
      <NotesWorkspace
        initialPage={page}
        initialOverview={{ counts, titles }}
        initialOrganization={organization}
        projects={projects}
        agents={agents}
        groups={groups}
        initialNoteId={note}
      />
    </div>
  );
}
