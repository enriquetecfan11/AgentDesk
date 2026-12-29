'use client';

import { Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { isItemActive, NAV_GROUPS, type NavBadges, type NavItem } from '@/components/shell/nav';
import { CountBadge } from '@/components/shell/top-nav';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

const SETTINGS: NavItem = { href: '/settings', label: 'Ajustes', icon: Settings };

/**
 * Phone navigation: every section in a drawer. Radix handles closing on overlay
 * click and Escape.
 */
export function MobileNav({
  open,
  onOpenChange,
  badges,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  badges?: NavBadges;
}) {
  const pathname = usePathname();

  const link = (item: NavItem) => {
    const active = isItemActive(pathname, item);

    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={() => onOpenChange(false)}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex min-h-11 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            active
              ? 'bg-sidebar-active text-white'
              : 'text-sidebar-foreground hover:bg-sidebar-active/60 hover:text-white',
          )}
        >
          <item.icon className="size-4" aria-hidden />
          {item.label}
          <CountBadge
            count={item.badge ? (badges?.[item.badge] ?? 0) : 0}
            className="ml-auto"
          />
        </Link>
      </li>
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-72 max-w-[85vw] border-r-0 bg-sidebar p-0 text-sidebar-foreground [&>button]:text-sidebar-foreground [&>button]:hover:text-white"
      >
        <SheetTitle className="sr-only">Navegación</SheetTitle>
        <nav aria-label="Secciones" className="h-full space-y-3 overflow-y-auto px-2 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {group.items.length > 1 && (
                <p className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wide opacity-70">
                  {group.label}
                </p>
              )}
              <ul>{group.items.map(link)}</ul>
            </div>
          ))}
          <ul className="border-t border-white/10 pt-2">{link(SETTINGS)}</ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
