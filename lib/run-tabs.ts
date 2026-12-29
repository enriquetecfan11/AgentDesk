/** Tabs of the run page. Outside the client component so the server can read `?tab=`. */
export const RUN_TABS = ['resumen', 'logs', 'artefactos', 'actividad'] as const;

export type RunTab = (typeof RUN_TABS)[number];
