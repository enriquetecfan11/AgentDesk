# Rediseño 0.3.0 — Navegación y Knowledge Hub

> **Estado:** la base compiló y pasó las pruebas; el refinado de la interfaz de Notas está sin validar
> (ver «Sin validar»).
> Los vaults, antes «Próximamente», ya funcionan: ver [obsidian.md](obsidian.md). Capturas en
> [`screenshots/0.3.0/`](../screenshots/0.3.0/).

## Navegación global

La barra lateral se sustituye por una barra superior (`components/shell/top-nav.tsx`):
AgentDesk · Inicio · Proyectos · Notas · Agentes · buscador · + Crear · Ajustes · usuario.

- **Inicio** (`/`, `components/home/`) es una rejilla: «Mi trabajo» (Hoy, Próximas, Inbox),
  «Requiere atención» y Agentes arriba; actividad reciente y observabilidad (errores y runs) abajo.
  Desde 1200×700 ocupa la pantalla sin scroll global; si algo no cabe, se desplaza el panel. Desde
  940 px de alto muestra más filas. Inbox, Hoy, Próximas y Actividad ya no están en el menú: se
  abren desde sus paneles, la paleta o los atajos.

- Los grupos se definen en `components/shell/nav.ts`.
- El contador de aprobaciones aparece en «Agentes» y en «Aprobaciones».
- En móvil, `mobile-nav.tsx` muestra las mismas secciones en un panel.
- Las rutas existentes no cambian. «Tablero» se añade a «Ir a» en la paleta.
- Identidad sin cambios: mismos tokens, colores y logotipo.

## Notas

AgentDesk y los dos vaults comparten marco (`components/notes/knowledge-layout.tsx`): explorador,
contenido y un panel derecho que está cerrado hasta que se pide. Cada lado conserva su lógica. El
selector **AgentDesk · Principal · Descartes**, arriba del explorador, cambia de origen.

| Zona | Contenido |
|---|---|
| Explorador (AgentDesk) | Búsqueda, filtros desplegables (colección, estado, ecosistema, agente, autoría, carpeta, categoría, etiqueta), nueva nota o plantilla, organizar/importar/exportar, bandeja de revisión, favoritas, recientes y un árbol de carpetas con sus notas, más «Sin carpeta» |
| Explorador (vaults) | Búsqueda en este vault o en ambos, nota o carpeta nueva, propuestas de agentes y árbol de archivos |
| Editor | Pestañas, una barra (ruta, guardado, modo, favorita, panel, más opciones) y el texto |
| Barra de revisión | Estado, selector de destino y la acción que corresponde, pedir cambios; ubicación real, ruta y sincronización |
| Panel derecho | **Propiedades**, **Actividad** y **Enlaces** |

### Destino y acción principal

El destino elegido solo decide qué botón se ofrece; no cambia nada hasta pulsarlo. Exportar abre
antes el diálogo de ruta. Por defecto es el vault que ya tiene la nota o, si no hay, AgentDesk.

| Estado | AgentDesk | Vault principal | Vault descartes |
|---|---|---|---|
| Borrador, cambios solicitados | Enviar a revisión | Aprobar y exportar | Descartar y exportar |
| Pendiente, en revisión | Aprobar | Aprobar y exportar | Descartar y exportar |
| Aprobada | — | Exportar | No disponible |
| Descartada | Restaurar | Restaurar | Exportar a descartes |
| Archivada | Restaurar | Restaurar | Restaurar |

«Sin carpeta» sale del mismo listado paginado que el resto: con más de 100 notas puede hacer falta
«Cargar más» para verlas todas.

### Timeline de Actividad

Solo muestra registros que la interfaz ya podía leer. En una nota de AgentDesk: versiones,
comentarios, cambios solicitados, aprobaciones, historial de Obsidian y trabajos en cola o fallidos.
En un archivo de vault: versiones guardadas y propuestas de agentes.

Limitaciones, sin datos inventados para cubrirlas:

- El registro de actividad de una nota no se expone a la interfaz. No constan quién envió a revisión,
  empezó la revisión, archivó, descartó o restauró (salvo que dejara un comentario), ni los cambios de
  carpeta, etiquetas u otros metadatos.
- De Obsidian llegan como máximo las 15 últimas entradas del historial y los 5 últimos trabajos.
- Los archivos de un vault no tienen comentarios ni historial de sincronización propio, y sus
  propuestas traen la fecha en que se hicieron, no la de la decisión.

- **Recientes** son las notas modificadas en los últimos 7 días.
- El menú de la lista no permite aprobar ni pedir cambios: se hace con la nota a la vista.
- Al salir de una nota se guarda lo que el autoguardado aún no había enviado.
- Se recuerdan en el navegador: anchos y plegado de paneles, secciones, carpetas, modo del editor,
  orden, pestañas abiertas y pestaña del panel derecho.

### Atajos

| Atajo | Acción |
|---|---|
| `Ctrl/⌘ O` | Abrir una nota por título |
| `Ctrl/⌘ S` | Guardar |
| `Ctrl/⌘ E` · `Ctrl/⌘ ⇧ E` | Editar/vista previa · vista dividida |
| `Ctrl/⌘ .` | Concentración |
| `Ctrl Alt N` · `W` · `←` `→` | Nueva nota · cerrar pestaña · cambiar de pestaña |
| `Ctrl Alt B` · `I` | Explorador · panel derecho |

## Agentes, «+ Crear» y captura (fase 3.2)

Solo interfaz: mismos datos, endpoints y permisos.

- **Listado:** filas agrupadas por ecosistema (grupo de agentes), búsqueda, filtros de estado,
  ecosistema, acceso y credenciales, contadores y menú por agente.
- **Ficha:** Resumen, Conexión (tokens, MCP/REST), Permisos (acceso, notas, scopes por token),
  Actividad (delegaciones y runs) y Ajustes. `?tab=` abre una pestaña.
- **Tres estados distintos:** agente habilitado (`status`), acceso autorizado (`directAccess`) y
  credenciales activas (tokens sin revocar ni caducar). No se muestra estado de conexión: solo el
  último uso de cada token. «En pausa» no invalida los tokens; archivado o sin acceso, sí.
- **+ Crear** (`components/shell/create-menu.tsx`): captura, tarea, nota, proyecto y agente. La nota
  no tiene formulario: se crea en blanco en Notas (`/notes?nueva=1`).
- **Captura rápida** (`components/capture/capture-dialog.tsx`): sale de la paleta a un modal propio.
  El parser no cambia.

## Supervisión (fase 3.3)

Solo interfaz: mismos datos, endpoints, permisos y caducidades.

- **Aprobaciones:** lista y detalle (en móvil, de uno en uno), filtros por estado y agente. Todos los
  argumentos se ven completos; el JSON original está plegado. Nada se selecciona solo y un rechazo
  sigue exigiendo motivo.
- **Runs:** consola con estado, agente, duración, búsqueda y filtros. Detalle con `?tab=`: Resumen,
  Logs (nivel, búsqueda, seguir), Artefactos y Actividad.
- **Relaciones:** la tarea muestra su agente, aprobaciones y runs; runs y aprobaciones enlazan entre
  sí, con la tarea y con el agente. `/approvals` admite `agentId`, `taskId`, `estado` e `id`;
  `/runs` admite `agentId`, `taskId` y `estado`.

La Actividad de un run se compone con las fechas que ya existen (creación, inicio, fin, artefactos y
aprobaciones): el backend no guarda un historial de cambios de estado.

## Inicio: Inbox, Hoy y Próximas (fase 3.4)

Solo interfaz: mismas rutas, endpoints, permisos y reglas de tareas y recurrencias.

- **Inbox:** tareas abiertas para procesar, con «Hoy», «Mañana», proyecto y prioridad en la fila, y
  completadas y canceladas plegadas.
- **Hoy:** Vencidas, En curso, Pendientes y Completadas hoy (plegada). Esta última sale de las tareas
  ya completadas con fecha de hoy o anterior cuya fecha de cierre es hoy.
- **Próximas:** todas las fechas; pulsar un día filtra la lista.
- **Detalle:** panel lateral plegable desde 1024 px; por debajo, y en Tareas, Tablero y Proyectos,
  el modal. El cuerpo es el mismo: relacionado va tras las subtareas y repetición, autonomía y lease
  quedan en «Más opciones».
- **Captura:** la caja fija desaparece; queda el botón que abre la captura rápida (`C`).

La fila de tarea es compartida, así que Tareas también muestra etiquetas y prioridad compactas.

## Trabajo: Tareas, Tablero y Proyectos (fase 3.5)

Solo interfaz: mismos endpoints, permisos y reglas. Sin relaciones ni métricas nuevas.

- **Compartido:** fila, tarjeta, menú «⋯», desplegable «Filtrar», responsable y detalle (panel lateral
  desde 1024 px, modal por debajo).
- **Tareas:** lista agrupada por estado o tablero. El responsable se ve y se filtra; no se asigna desde
  la interfaz, como antes.
- **Tablero:** mismo arrastre (ratón y táctil) y mismo cálculo de orden.
- **Proyecto:** `?tab=` abre Resumen, Tareas, Tablero, Notas o Actividad. Notas es una lista de solo
  lectura que enlaza a Notas. Actividad filtra las últimas 500 entradas del workspace a ese proyecto y
  sus tareas: lo anterior, y las tareas ya borradas, no aparecen.

## Persistencia y API

- **Migración `0012_note_favorites`.** Tabla `note_favorites (user_id, note_id)`, solo aditiva. Se
  guarda en el servidor para que las favoritas no dependan del navegador ni del origen. Marcar una
  favorita no cambia la revisión de la nota.
- **API de la interfaz** (sesión): `GET /api/notes` admite `sort`, `favorite=1` y `recent=1`;
  `GET /api/notes/overview` añade `favorites`, `mine`, `recent` y `sync`; `PUT|DELETE
  /api/notes/{id}/favorite`. Son adiciones compatibles.

## Sin validar

El marco de tres zonas, la barra de revisión y el timeline **no se han compilado, probado ni abierto en
el navegador**, y las capturas de `screenshots/0.3.0/` son anteriores a ellos. Tampoco se han repasado a mano todas las rutas en escritorio, tablet y móvil, ni los
atajos, pestañas y borradores de las notas de AgentDesk.

La fase 3.3 (Aprobaciones, Runs y relaciones) tampoco se ha compilado, probado ni abierto.

La fase 3.4 (Inicio) tampoco se ha compilado, probado ni abierto.

La fase 3.5 (Trabajo) tampoco se ha compilado, probado ni abierto.

La fase 3.2 (Agentes, «+ Crear» y captura) tampoco se ha compilado, probado ni abierto. Queda:
`npm run build`, los tests y un recorrido en ambos temas y en móvil (filtros, pestañas, crear agente y
token, delegar, las cinco entradas de «+ Crear» y la tecla `C`).
