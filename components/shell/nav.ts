import {
  Activity,
  Bot,
  CalendarCheck,
  CalendarDays,
  FolderKanban,
  Inbox,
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
};

/** A group with several items opens a menu; with one, it is a direct link. */
export type NavGroup = { label: string; icon: LucideIcon; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Inicio',
    icon: Inbox,
    items: [
      { href: '/inbox', label: 'Inbox', icon: Inbox },
      { href: '/today', label: 'Hoy', icon: CalendarCheck },
      { href: '/upcoming', label: 'Próximas', icon: CalendarDays },
    ],
  },
  {
    label: 'Trabajo',
    icon: ListChecks,
    items: [
      { href: '/tasks', label: 'Tareas', icon: ListChecks },
      { href: '/board', label: 'Tablero', icon: SquareKanban },
      { href: '/projects', label: 'Proyectos', icon: FolderKanban },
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
  {
    label: 'Actividad',
    icon: Activity,
    items: [{ href: '/activity', label: 'Actividad', icon: Activity }],
  },
];

export const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);
