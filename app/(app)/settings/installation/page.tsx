import { Row, RowList, SettingsCard, SettingsSection } from '@/components/settings/parts';
import { getBaseUrl } from '@/lib/base-url';
import { getEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export default async function InstallationSettingsPage() {
  const env = getEnv();
  const baseUrl = await getBaseUrl();

  return (
    <SettingsSection
      title="Instalación"
      description="Datos de este servidor. Son de solo lectura: se definen en su entorno."
    >
      <SettingsCard title="Direcciones">
        <RowList>
          <Row label="URL base" value={env.APP_BASE_URL} mono />
          {env.APP_EXTRA_ORIGINS.length > 0 && (
            <Row label="Otras URLs" value={env.APP_EXTRA_ORIGINS.join(', ')} mono />
          )}
          {baseUrl !== env.APP_BASE_URL && <Row label="Estás entrando por" value={baseUrl} mono />}
        </RowList>
      </SettingsCard>

      <SettingsCard title="Servidor">
        <RowList>
          <Row label="Directorio de subidas" value={env.UPLOADS_DIR} mono />
          <Row label="Entorno" value={env.NODE_ENV} mono />
        </RowList>
      </SettingsCard>

      <p className="text-xs text-muted-foreground">
        Todo se ejecuta en tu propia máquina. No hay servicios externos ni telemetría.
      </p>
    </SettingsSection>
  );
}
