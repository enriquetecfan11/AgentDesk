import { Row, RowList, SettingsCard, SettingsSection } from '@/components/settings/parts';
import { requireUser } from '@/lib/auth/session';
import { PASSWORD_MIN_LENGTH } from '@/lib/constants';
import { countLabels } from '@/lib/domain/labels';
import { countProjects } from '@/lib/domain/projects';
import { countTasks } from '@/lib/domain/tasks';

export const dynamic = 'force-dynamic';

export default async function GeneralSettingsPage() {
  const user = await requireUser();

  // Counts, not lists: this screen shows numbers, so counting in SQL avoids
  // loading every task (with its labels and project) just to read `.length`.
  const [taskCount, projectCount, labelCount] = await Promise.all([
    countTasks(),
    countProjects(),
    countLabels(),
  ]);

  return (
    <SettingsSection title="General" description="Tu cuenta y el contenido de este espacio.">
      <SettingsCard title="Usuario">
        <RowList>
          <Row label="Nombre" value={user.name} />
          <Row label="Email" value={user.email} />
          <Row label="Contraseña" value={`mínimo ${PASSWORD_MIN_LENGTH} caracteres (Argon2id)`} />
        </RowList>
      </SettingsCard>

      <SettingsCard title="Contenido">
        <dl className="grid grid-cols-3 divide-x divide-border">
          {[
            ['Tareas', taskCount],
            ['Proyectos', projectCount],
            ['Etiquetas', labelCount],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0 px-4 py-3">
              <dt className="truncate text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </SettingsCard>
    </SettingsSection>
  );
}
