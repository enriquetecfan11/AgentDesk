'use client';

import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

const OPTIONS = [
  { value: 'light', label: 'Claro', hint: 'Fondo claro siempre.', icon: Sun },
  { value: 'dark', label: 'Oscuro', hint: 'Fondo oscuro siempre.', icon: Moon },
  { value: 'system', label: 'Sistema', hint: 'Sigue el ajuste del dispositivo.', icon: Monitor },
] as const;

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // The server cannot know the chosen theme: nothing is marked until hydration.
  useEffect(() => setMounted(true), []);

  return (
    <div role="group" aria-label="Tema" className="grid gap-2 p-4 sm:grid-cols-3">
      {OPTIONS.map((option) => {
        const selected = mounted && (theme ?? 'system') === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => setTheme(option.value)}
            className={cn(
              'flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
              selected ? 'border-ring bg-muted' : 'border-border hover:bg-muted/60',
            )}
          >
            <span className="flex w-full items-center gap-2 text-sm font-medium">
              <option.icon className="size-4" aria-hidden />
              {option.label}
              {selected && <Check className="ml-auto size-4" aria-hidden />}
            </span>
            <span className="text-xs text-muted-foreground">{option.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
