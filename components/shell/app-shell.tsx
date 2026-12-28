'use client';

import { useEffect, useState } from 'react';

import { MobileNav } from '@/components/shell/mobile-nav';
import type { NavBadges } from '@/components/shell/nav';
import { TopNav } from '@/components/shell/top-nav';
import { useMediaQuery } from '@/hooks/use-media-query';

/**
 * The structural shell every authenticated page renders inside.
 *
 * Layout contract:
 *  - the root is a full-height column that never scrolls, so no horizontal
 *    scroll can leak out of a page;
 *  - the global navigation is a compact bar on top, which leaves the sides to
 *    each section;
 *  - `main` is the single vertical scroller.
 */
export function AppShell({
  user,
  badges,
  children,
}: {
  user: { name: string; email: string };
  badges?: NavBadges;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)');

  // Growing past the phone breakpoint must not leave the drawer hanging open.
  useEffect(() => {
    if (isDesktop) setDrawerOpen(false);
  }, [isDesktop]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      {/* First thing in the tab order: jumps past the navigation. */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      >
        Saltar al contenido
      </a>

      <TopNav user={user} badges={badges} onOpenMobile={() => setDrawerOpen(true)} />

      {/* tabIndex={-1} so the skip link can actually move the focus here. */}
      <main
        id="contenido"
        tabIndex={-1}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden focus:outline-none"
      >
        {children}
      </main>

      <MobileNav open={drawerOpen} onOpenChange={setDrawerOpen} badges={badges} />
    </div>
  );
}
