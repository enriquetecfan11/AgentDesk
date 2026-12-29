import Link from 'next/link';

import { CopyButton } from '@/components/agents/connection-parts';
import { Row, RowList, SettingsCard, SettingsSection } from '@/components/settings/parts';
import { getBaseUrl } from '@/lib/base-url';

export const dynamic = 'force-dynamic';

const LINK = 'text-sm underline underline-offset-4';

export default async function IntegrationsSettingsPage() {
  const mcpUrl = `${await getBaseUrl()}/api/mcp`;

  return (
    <SettingsSection
      title="Integraciones"
      description="Cómo se conectan otras herramientas con AgentDesk."
    >
      <SettingsCard title="API REST" description="Referencia y especificación OpenAPI.">
        <RowList>
          <Row label="Documentación de la API">
            <Link href="/docs" className={LINK}>
              Abrir documentación
            </Link>
          </Row>
          <Row label="Especificación de la API" mono>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="underline underline-offset-4">
              /api/openapi.json
            </a>
          </Row>
        </RowList>
      </SettingsCard>

      <SettingsCard title="MCP" description="Servidor MCP sobre HTTP, con el token de un agente.">
        <div className="flex items-center gap-2 py-1.5 pl-4 pr-2">
          <code className="min-w-0 flex-1 break-all font-mono text-xs">{mcpUrl}</code>
          <CopyButton value={mcpUrl} label="Copiar dirección MCP" />
        </div>
      </SettingsCard>

      <SettingsCard
        title="Agentes"
        description="Los tokens, permisos y ejemplos de conexión se gestionan en cada agente."
        action={
          <Link href="/agents" className={LINK}>
            Ir a Agentes
          </Link>
        }
      >
        <p className="px-4 py-3 text-xs text-muted-foreground">
          La dirección de arriba es la que estás usando ahora. La pestaña Conexión de cada agente
          ofrece las vías disponibles desde su máquina.
        </p>
      </SettingsCard>
    </SettingsSection>
  );
}
