import { SettingsCard, SettingsSection } from '@/components/settings/parts';
import { ThemePicker } from '@/components/settings/theme-picker';

export default function AppearanceSettingsPage() {
  return (
    <SettingsSection title="Apariencia" description="Cómo se ve AgentDesk.">
      <SettingsCard title="Tema" description="Se aplica al instante y se guarda en este navegador.">
        <ThemePicker />
      </SettingsCard>
    </SettingsSection>
  );
}
