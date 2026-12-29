import { ObsidianSettings } from '@/components/obsidian/obsidian-settings';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import { listOrganization } from '@/lib/domain/note-organization';

export const dynamic = 'force-dynamic';

export default async function ObsidianSettingsPage() {
  const organization = await listOrganization(HUMAN_VIEWER);

  return <ObsidianSettings organization={organization} />;
}
