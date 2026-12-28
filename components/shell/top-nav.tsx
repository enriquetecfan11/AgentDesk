'use client';

import {
  ChevronDown,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';

import { isActive, NAV_GROUPS, type NavBadges, type NavItem } from '@/components/shell/nav';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { api } from '@/lib/api-client';
import { openCapture, openCommandPalette } from '@/lib/events';
import { cn } from '@/lib/utils';

const ITEM = cn(
  'relative flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
);
const IDLE = 'text-sidebar-foreground hover:bg-sidebar-active/70 hover:text-white';
const ACTIVE = 'bg-sidebar-active text-white';
const ICON_BUTTON =
  'size-9 shrink-0 text-sidebar-foreground hover:bg-sidebar-active hover:text-white';

/** Marks the current section without relying on the background alone. */
function ActiveMark() {
  return (
    <span
      aria-hidden
      className="absolute inset-x-2 -bottom-2 h-0.5 rounded-full bg-accent animate-in fade-in-0 zoom-in-95"
    />
  );
}

export function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;

  return (
    <span
      className={cn(
        'shrink-0 rounded-full bg-accent px-1.5 text-[10px] font-semibold leading-4 text-accent-foreground',
        className,
      )}
    >
      {count}
      <span className="sr-only"> esperando tu decisión</span>
    </span>
  );
}

/**
 * The compact global navigation. Sidebars are left to each section for its own
 * contextual navigation.
 */
export function TopNav({
  user,
  badges,
  onOpenMobile,
}: {
  user: { name: string; email: string };
  badges?: NavBadges;
  onOpenMobile: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const count = (item: NavItem) => (item.badge ? (badges?.[item.badge] ?? 0) : 0);
  const current = NAV_GROUPS.flatMap((group) => group.items).find((item) =>
    isActive(pathname, item.href),
  );
  const settingsActive = isActive(pathname, '/settings');
  const title = current?.label ?? (settingsActive ? 'Ajustes' : 'AgentDesk');

  async function signOut() {
    try {
      await api.post('/api/auth/logout');
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-white/5 bg-sidebar px-2 md:px-3">
      <Button
        variant="ghost"
        size="icon"
        onClick={onOpenMobile}
        className={cn(ICON_BUTTON, 'md:hidden')}
        aria-label="Abrir menú"
        title="Abrir menú"
      >
        <Menu className="size-5" />
      </Button>

      <Link
        href="/inbox"
        className="flex shrink-0 items-center gap-2 rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:mr-3"
        aria-label="AgentDesk, ir al Inbox"
      >
        <span className="grid size-6 place-items-center rounded bg-accent text-[11px] font-bold text-accent-foreground">
          AD
        </span>
        <span className="hidden text-sm font-semibold tracking-tight text-white lg:inline">
          AgentDesk
        </span>
      </Link>

      {/* The page's name, for assistive technology and for phones. */}
      <h1 className="min-w-0 truncate text-sm font-medium text-white md:sr-only">{title}</h1>

      <nav aria-label="Secciones" className="hidden md:block">
        <ul className="flex items-center gap-0.5">
          {NAV_GROUPS.map((group) => {
            const active = group.items.find((item) => isActive(pathname, item.href));
            const total = group.items.reduce((sum, item) => sum + count(item), 0);
            const [first] = group.items;

            if (group.items.length === 1) {
              return (
                <li key={group.label}>
                  <Link
                    href={first.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(ITEM, active ? ACTIVE : IDLE)}
                  >
                    <group.icon className="hidden size-3.5 lg:block" aria-hidden />
                    {group.label}
                    {active && <ActiveMark />}
                  </Link>
                </li>
              );
            }

            return (
              <li key={group.label}>
                <DropdownMenu>
                  <DropdownMenuTrigger className={cn(ITEM, active ? ACTIVE : IDLE)}>
                    <group.icon className="hidden size-3.5 lg:block" aria-hidden />
                    {group.label}
                    {active && active.label !== group.label && (
                      <span className="hidden text-sidebar-foreground xl:inline">
                        · {active.label}
                      </span>
                    )}
                    <CountBadge count={total} />
                    <ChevronDown className="size-3 opacity-60" aria-hidden />
                    {active && <ActiveMark />}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    {group.items.map((item) => (
                      <DropdownMenuItem key={item.href} asChild>
                        <Link
                          href={item.href}
                          aria-current={isActive(pathname, item.href) ? 'page' : undefined}
                          className={cn(
                            'gap-2',
                            isActive(pathname, item.href) && 'bg-muted font-medium',
                          )}
                        >
                          <item.icon className="size-4" aria-hidden />
                          {item.label}
                          <CountBadge count={count(item)} className="ml-auto" />
                        </Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={openCommandPalette}
          className={cn(
            ITEM,
            IDLE,
            'w-9 justify-center px-0 lg:w-48 lg:justify-start lg:border lg:border-white/10 lg:px-2.5 xl:w-60',
          )}
          aria-label="Buscar o ejecutar un comando"
        >
          <Search className="size-4 shrink-0 lg:size-3.5" />
          <span className="hidden text-xs lg:inline">Buscar o ejecutar…</span>
          <kbd className="ml-auto hidden rounded border border-white/10 px-1 font-mono text-[10px] lg:inline">
            ⌘K
          </kbd>
        </button>

        <Button
          size="sm"
          onClick={openCapture}
          className="h-8 w-9 gap-1.5 bg-accent px-0 text-accent-foreground hover:bg-accent/90 xl:w-auto xl:px-3"
          aria-label="Captura rápida"
          title="Captura rápida (C)"
        >
          <Plus className="size-4" />
          <span className="hidden text-xs xl:inline">Capturar</span>
        </Button>

        <Link
          href="/settings"
          aria-current={settingsActive ? 'page' : undefined}
          aria-label="Ajustes"
          title="Ajustes"
          className={cn(ITEM, 'w-9 justify-center px-0', settingsActive ? ACTIVE : IDLE)}
        >
          <Settings className="size-4" />
          {settingsActive && <ActiveMark />}
        </Link>

        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(ITEM, IDLE, 'w-9 justify-center px-0')}
            aria-label={`Menú de ${user.name}`}
          >
            <span className="grid size-6 place-items-center rounded-full bg-white/10 text-xs font-medium text-white">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="leading-tight">
              <span className="block truncate text-sm">{user.name}</span>
              <span className="block truncate text-xs font-normal text-muted-foreground">
                {user.email}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Tema
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light" className="gap-2">
                <Sun className="size-4" />
                Claro
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark" className="gap-2">
                <Moon className="size-4" />
                Oscuro
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system" className="gap-2">
                <Monitor className="size-4" />
                Sistema
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()} className="gap-2">
              <LogOut className="size-4" />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
