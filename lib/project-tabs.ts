/** Tabs of the project page. Outside the client component so the server can read `?tab=`. */
export const PROJECT_TABS = ['resumen', 'tareas', 'tablero', 'notas', 'actividad'] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number];
