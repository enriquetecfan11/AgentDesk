import {
  Bot,
  FolderKanban,
  House,
  ListChecks,
  NotebookPen,
  PlayCircle,
  ShieldCheck,
  SquareKanban,
  type LucideIcon,
} from 'lucide-react';

export type NavBadges = { approvals?: number };

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Name of a counter shown as a badge; the number comes from the layout. */
  badge?: keyof NavBadges;
  /** Detail screens without a menu entry of their own that belong to this item. */
  also?: { href: string; label: string }[];
};

/** A group with several items opens a menu; with one, it is a direct link. */
export type NavGroup = { label: string; icon: LucideIcon; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Inicio',
    icon: House,
    items: [
      {
        href: '/',
        label: 'Inicio',
        icon: House,
        also: [
          { href: '/inbox', label: 'Inbox' },
          { href: '/today', label: 'Hoy' },
          { href: '/upcoming', label: 'Próximas' },
          { href: '/activity', label: 'Actividad' },
        ],
      },
    ],
  },
  {
    label: 'Proyectos',
    icon: FolderKanban,
    items: [
      { href: '/projects', label: 'Proyectos', icon: FolderKanban },
      { href: '/tasks', label: 'Tareas', icon: ListChecks },
      { href: '/board', label: 'Tablero', icon: SquareKanban },
    ],
  },
  {
    label: 'Notas',
    icon: NotebookPen,
    items: [{ href: '/notes', label: 'Notas', icon: NotebookPen }],
  },
  {
    label: 'Agentes',
    icon: Bot,
    items: [
      { href: '/agents', label: 'Agentes', icon: Bot },
      { href: '/approvals', label: 'Aprobaciones', icon: ShieldCheck, badge: 'approvals' },
      { href: '/runs', label: 'Runs', icon: PlayCircle },
    ],
  },
];

export const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export const isItemActive = (pathname: string, item: NavItem) =>
  isActive(pathname, item.href) || (item.also?.some((page) => isActive(pathname, page.href)) ?? false);
