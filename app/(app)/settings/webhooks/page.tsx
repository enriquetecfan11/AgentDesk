import { WebhooksSettings } from '@/components/webhooks/webhooks-settings';
import { listWebhooks } from '@/lib/domain/webhooks';

export const dynamic = 'force-dynamic';

export default async function WebhooksSettingsPage() {
  const webhooks = await listWebhooks();

  return <WebhooksSettings initialWebhooks={webhooks} />;
}
