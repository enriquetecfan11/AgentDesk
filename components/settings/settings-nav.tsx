'use client';

import {
  NotebookPen,
  Palette,
  Plug,
  Server,
  SlidersHorizontal,
  Webhook,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

const SECTIONS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: '/settings', label: 'General', icon: SlidersHorizontal },
  { href: '/settings/appearance', label: 'Apariencia', icon: Palette },
  { href: '/settings/obsidian', label: 'Obsidian', icon: NotebookPen },
  { href: '/settings/webhooks', label: 'Webhooks', icon: Webhook },
  { href: '/settings/integrations', label: 'Integraciones', icon: Plug },
  { href: '/settings/installation', label: 'Instalación', icon: Server },
];

/** A side menu on wide screens; a strip that scrolls sideways on a phone. */
export function SettingsNav() {
  const pathname = usePathname();
  const current = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pathname]);

  return (
    <nav
      aria-label="Ajustes"
      className="shrink-0 border-b border-border md:w-48 md:border-b-0 md:border-r"
    >
      <p className="hidden px-4 pb-2 pt-4 text-[11px] font-medium uppercase tracking-wide text-muted-foreground md:block">
        Ajustes
      </p>
      <ul className="flex gap-0.5 overflow-x-auto p-2 md:flex-col md:pt-0">
        {SECTIONS.map((section) => {
          const active = pathname === section.href;
          return (
            <li key={section.href} className="shrink-0">
              <Link
                ref={active ? current : undefined}
                href={section.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-2.5 text-[13px] transition-colors md:h-8',
                  active
                    ? 'bg-muted font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <section.icon className="size-3.5 shrink-0" aria-hidden />
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
