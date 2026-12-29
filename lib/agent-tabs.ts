/** Tabs of the agent page. Outside the client component so the server can read `?tab=`. */
export const AGENT_TABS = ['resumen', 'conexion', 'permisos', 'actividad', 'ajustes'] as const;

export type AgentTab = (typeof AGENT_TABS)[number];
