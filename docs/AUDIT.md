# Auditoría integral de AgentDesk (previa a 0.2.0)

- **Fecha:** 28-12-2026
- **Versión auditada:** 0.1.0 (`main`, commit `e17c721`; MCP `SERVER_VERSION` 2.0.0)
- **Alcance:** arquitectura, dependencias, datos, calidad, seguridad, funcionalidades, API REST, MCP, webhooks, ciclo de vida de agentes, UI/UX, tests, rendimiento y estabilidad.
- **Cambios realizados:** solo este documento. No se ha tocado el código ni los datos existentes; no se ha aplicado ninguna corrección.

## Cómo leer este informe

**Prioridades**

| Nivel | Significado |
|---|---|
| **P0** | Rompe la garantía central (el humano controla lo que hacen los agentes). Corregir antes de cualquier otra cosa. |
| **P1** | Fallo funcional o de seguridad importante. Debe entrar en 0.2.0. |
| **P2** | Robustez, deuda o usabilidad con impacto moderado. |
| **P3** | Limpieza, documentación y mejoras menores. |

**Nivel de evidencia**

- **[V] Verificado:** reproducido en una instancia desechable.
- **[E] Estático:** deducido de la lectura del código; no se ha ejecutado.

---

## 1. Resumen ejecutivo

AgentDesk tiene una base buena: capas claras (`app` → `lib/domain` → `lib/db`), TypeScript estricto, validación con Zod, contraseñas con Argon2id, tokens guardados como hash, sin desviación entre esquema y migraciones, y compila, tipa y pasa sus pruebas.

El problema principal es que **las garantías de supervisión humana solo se cumplen en una parte de las puertas de entrada**. La política de autonomía, aprobaciones y *leases* se aplica en algunas herramientas MCP, pero la API REST v1 y otras herramientas MCP la esquivan. Además, un artefacto HTML subido por un agente ejecuta JavaScript con la sesión del humano, con lo que un agente podría aprobarse a sí mismo.

A la vez, el flujo legítimo de aprobación está incompleto: una acción MCP retenida y después aprobada **vuelve a quedar retenida** al reintentarla.

**Recomendación:** no empezar funcionalidades nuevas de 0.2.0 hasta cerrar los tres P0, y dedicar la primera parte de la versión a los P1.

| Prioridad | Hallazgos |
|---|---|
| P0 | 3 |
| P1 | 13 |
| P2 | 17 |
| P3 | 8 |

---

## 2. Comprobaciones ejecutadas

Se ejecutaron sobre una copia del repositorio (`git archive HEAD`), con PostgreSQL 16 temporal y datos de prueba. La máquina no tenía `npm`, Docker ni `psql` disponibles.

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | ✅ Sin errores |
| `vitest run` | ✅ 17 archivos, 261 pruebas |
| `next build` | ✅ (ver nota) |
| Migraciones 0000–0003 sobre base vacía | ✅ |
| `drizzle-kit generate` | ✅ «No schema changes» |
| `npm run db:reset` | ❌ Falla (ver P2-08) |
| `scripts/smoke.sh` | ✅ 192/192 (ver nota) |
| `npm audit` | ⚠️ 8 avisos (1 crítico, 7 moderados); 2 moderados en producción |
| Sondas dirigidas de permisos y ciclo de vida | ❌ Fallos confirmados (secciones 4 y 5) |
| 13 pantallas en escritorio, oscuro y móvil (Chromium *headless*) | ✅ Sin errores de consola ni desbordamiento de página; ❌ fallos visuales (sección 8) |

**Notas**

- El primer `next build` se detuvo con un aviso de seguridad propio de Next 16.4.2 que recomienda actualizar; al reintentar compiló. No se actualizó nada.
- En `smoke.sh`, 3 pruebas de webhooks fallaron porque `host.docker.internal` no existe sin Docker. Con una copia temporal apuntando a `127.0.0.1` pasaron las 192.

**No verificado:** `docker compose` (build y arranque), `backup.sh`/`restore.sh`, pruebas de carga, lectores de pantalla, contraste de color, navegadores distintos de Chromium y dispositivos reales.

---

## 3. Arquitectura, dependencias y modelo de datos

### 3.1 Arquitectura

- Next.js 16 (App Router, salida `standalone`) + React 19 + PostgreSQL 16 + Drizzle + postgres.js.
- Autenticación propia: cookie `httpOnly`/`SameSite=Lax` para el humano; `Bearer agt_…` con *scopes* para agentes.
- MCP implementado a mano (JSON-RPC en `POST /api/mcp`) con puente stdio en `mcp/agentdesk-mcp.mjs`.
- SSE en memoria (`lib/realtime.ts`): **solo funciona con una instancia**. Es coherente con el producto, pero conviene declararlo como restricción.

**Debilidad estructural:** la autorización de negocio (autonomía, *lease*, propiedad, aprobación) vive en los adaptadores (herramientas MCP) y no en `lib/domain`. Cada ruta nueva tiene que acordarse de aplicarla, y varias no lo hacen. Es la causa común de P0-02, P0-03, P1-05 y P1-06.

### 3.2 Dependencias

| Paquete | Situación |
|---|---|
| `next` 16.4.2 | 7 avisos moderados (rango 16.0.0–16.4.4), entre ellos `GHSA-pc58-hwjq-p385` (inyección de respuestas entre clientes en instalaciones autoalojadas que reenvían respuestas de `fetch`). Última: 16.5.3. |
| `vite` (vía `vitest`) | Aviso crítico `GHSA-p4f5-76q4-ffq7`; solo desarrollo. |
| `esbuild` ≤0.24.2 (vía `drizzle-kit`) | Moderado; solo desarrollo. |
| `semver`, `postcss-selector-parser` | Moderados. |

Menores atrasadas: Radix, `postgres` 3.4.12, `vitest` 5.1. Mayores disponibles que no urgen: Tailwind 4, TypeScript 7, `postgres` 4.

### 3.3 Modelo de datos

- **Asignación polimórfica sin clave foránea** (`assignee_type` + `assignee_id`): se aceptan asignatarios inexistentes [V].
- **Dos sistemas de aprobación paralelos:** `delegations.requires_approval`/`approved_at` y la tabla `approvals`, con funciones `countPendingApprovals` duplicadas.
- **Tablas sin uso:** `decisions` y `saved_views` no aparecen fuera de `lib/db/schema.ts`.
- **Comentarios guardados en `activity_log`:** sin edición ni borrado, y sin índice por `entity_type`/`entity_id`.
- **Unicidad de títulos de nota:** la base distingue mayúsculas y acentos y la aplicación no; dos peticiones simultáneas pueden crear duplicados [E].
- **Escrituras de varios pasos sin transacción:** etiquetas de tarea, decisión de aprobación + creación de delegación, artefacto (fila antes que fichero), entre otras.

---

## 4. Hallazgos P0

### P0-01 · XSS almacenado mediante artefactos de agente [V]

- **Evidencia:** `app/api/artifacts/[id]/route.ts:32` sirve los artefactos `text`/`url` *inline* con el `mimeType` que elige el agente, sin `Content-Disposition` ni CSP. `next.config.js` no define CSP.
- **Reproducción:** un agente adjunta un artefacto `kind:"text"`, `mimeType:"text/html"` con un `<script>`. Al abrirlo con sesión humana (botón «Ver» del run), el script se ejecutó y obtuvo **200** en `GET /api/approvals`.
- **Riesgo:** el script actúa como el humano: aprobar sus propias peticiones, crear tokens, borrar datos, configurar un webhook que exfiltre. (En la prueba solo se leyó; esas escrituras usan la misma cookie.)
- **Mejora:** servir siempre como descarga o como `text/plain`; lista blanca de tipos; `Content-Security-Policy: sandbox; default-src 'none'` y `X-Content-Type-Options: nosniff`; CSP global. Idealmente, contenido de agentes en otro origen.

### P0-02 · La API REST v1 y `update_task` esquivan aprobación, autonomía y *lease* [V]

- **Evidencia:**
  - `app/api/v1/tasks/[id]/route.ts:29` (PATCH) y `:71` (DELETE) solo exigen `tasks:write`.
  - `lib/mcp/tools-workspace.ts:212-240`: `update_task` se clasifica como `update_task_status` (riesgo bajo), admite `autonomy` y no exige *lease*.
- **Reproducción:**
  - Tarea `suggest_only`: por MCP queda `pending_approval`; por REST v1 la misma petición devuelve 200, la cierra y cambia la autonomía a `autonomous_low_risk`.
  - El agente A canceló y **borró** una tarea con *lease* activo del agente B.
  - Por MCP, A elevó la autonomía y cerró una tarea de B.
- **Riesgo:** el nivel de autonomía no protege nada frente a un token con `tasks:write`; pérdida de datos (el borrado arrastra las subtareas).
- **Mejora:** una única política en `lib/domain`, obligatoria para REST y MCP; `autonomy` solo editable por el humano; exigir *lease* o asignación para modificar; borrado siempre con aprobación.

### P0-03 · La aprobación de delegaciones se puede saltar [V]

- **Evidencia:** `POST /api/v1/delegations` (`route.ts:50`) crea la delegación sin aprobación humana; `PATCH /api/v1/delegations/:id` (`route.ts:49`) no mira `requiresApproval` ni `approvedAt`.
- **Reproducción:** un agente delegó directamente en otro (201, `requiresApproval:false`) y completó una delegación que exigía aprobación (200, `completed`, `approvedAt:null`).
- **Riesgo:** un agente encarga trabajo a otros sin control; la casilla «requiere aprobación» no se hace cumplir.
- **Mejora:** misma puerta que la herramienta MCP de delegación; rechazar transiciones sin `approvedAt`; máquina de estados explícita.

---

## 5. Hallazgos P1

### Ciclo de vida de agentes y tareas

**P1-01 · Las tareas cerradas se reabren al caducar el *lease* [V]**
`releaseExpiredLeases` (`lib/domain/claims.ts:303`) no filtra por estado y pone `todo` a cualquier tarea con *lease* vencido. `update_task_status(done)` por MCP renueva el *lease* en lugar de liberarlo, y el cierre desde la UI tampoco lo libera. Probado: tareas cerradas por agente y por humano volvieron a `todo`.
*Riesgo:* trabajo repetido, incluidas acciones con efectos externos. *Mejora:* liberar el *lease* al pasar a estado terminal y barrer solo `in_progress`.

**P1-02 · Una acción MCP aprobada no llega a ejecutarse [V]**
`gateOrPark` (`lib/mcp/shared.ts:120`) no consulta aprobaciones previas. Tras aprobar, el reintento creó **otra** aprobación y la tarea siguió en `todo`.
*Mejora:* buscar una aprobación vigente para (agente, herramienta, tarea, argumentos) y consumirla una sola vez.

**P1-03 · Las aprobaciones no se consumen y la idempotencia mezcla peticiones [V]**
`createApproval` (`lib/domain/approvals.ts:163-192`) busca solo por (agente, `idempotencyKey`). Con la misma clave para otra tarea y otra herramienta (`shell.run`) devolvió la aprobación anterior. No existe estado «consumida».
*Mejora:* incluir herramienta, tarea y *hash* del *payload*; conflicto 409 si difieren; marcar el consumo.

**P1-04 · El *runner* elige la decisión más antigua y puede reutilizarla [E]**
`scripts/task-runner.mjs:185-191` toma el último elemento de una lista que viene ordenada por `createdAt` descendente, es decir, el más antiguo. Una aprobación antigua sigue valiendo, por ejemplo en una tarea recurrente.
*Mejora:* elegir la más reciente y consumirla. Añadir una prueba.

**P1-05 · Un agente puede escribir en los *runs* de otros [V]**
`log_run`, `finish_run`, `add_artifact`, `append_log` y `attach_artifact` no comprueban propiedad. Probado: A escribió logs, adjuntó y cerró como fallido un run de B. Un run terminado se pudo volver a `running`. `POST /api/v1/runs` acepta cualquier `delegationId`, lo que cambia el estado de delegaciones ajenas.
*Mejora:* verificar `run.agentId` y la delegación; impedir salir de estados terminales.

**P1-06 · Acciones destructivas sin puerta [V]**
`delete_note` (`tools-workspace.ts:589`) es `gatedAs: null`: un agente borró una nota escrita por el humano. También sin puerta: escrituras de notas, `update_delegation` y crear tareas raíz eligiendo la autonomía.
*Mejora:* borrado con aprobación; limitar la edición de contenido humano; autonomía por defecto fijada por el servidor.

**P1-07 · Un agente pausado sigue trabajando [V]**
`lib/auth/agent.ts:97` solo bloquea `archived`. En pausa creó tareas y reclamó trabajo.
*Mejora:* denegar escrituras y *claims* en `paused`.

**P1-08 · Una tarea recurrente se reclama en bucle [V]**
`claimNextTask` (`claims.ts:192`) no filtra por fecha: tras completarla, se reclamó de inmediato tres veces seguidas (29, 30 y 31 de diciembre). Además `includeUnassigned` es `true` por defecto, así que los agentes toman tareas sin asignar del humano.
*Mejora:* no entregar recurrentes futuras; que tomar tareas sin asignar sea opcional y explícito.

### Seguridad

**P1-09 · El flujo SSE filtra datos entre agentes [E]**
`app/api/v1/events/route.ts:20-42` no exige *scope*. Los eventos llevan la tarea completa, el *payload* de aprobaciones y los comentarios; los `run.log` no tienen `agentId` y pasan el filtro para todos.
*Mejora:* filtrar por *scope* y propiedad, y enviar solo identificadores.

**P1-10 · *Login* sin límite de intentos [V]**
40 contraseñas erróneas seguidas: 40 respuestas 401, sin retardo ni bloqueo.
*Mejora:* límite por IP y cuenta con espera progresiva.

**P1-11 · Next.js con avisos de seguridad conocidos [V]**
Ver 3.2. *Mejora:* actualizar a una versión corregida al inicio de 0.2.0 y volver a pasar las comprobaciones.

### Interfaz

**P1-12 · Los colores definidos en `lib/` no llegan al CSS: la prioridad «Urgente» es invisible [V]**
`tailwind.config.ts` solo escanea `pages/`, `components/` y `app/`; los colores de estado, prioridad y nivel de log están en `lib/constants.ts`. Faltan 21 clases en el CSS compilado (`bg-red-500`, `bg-orange-500`, `bg-blue-500`, `bg-zinc-400`, `text-red-400`, etc.). En el navegador, las cuatro barras de «Urgente» son transparentes; en «Alta» y «Normal» las barras activas no se ven y solo quedan las grises, de modo que la señal aparece invertida.
*Mejora:* añadir `./lib/**/*.{ts,tsx}` a `content`. Es un arreglo de una línea.

**P1-13 · Borrar una tarea desde la lista es inmediato y sin deshacer [V]**
El icono de papelera (`components/tasks/task-row.tsx:132-145`) llama directamente a `remove` (`task-workspace.tsx:94`, `tasks-view.tsx:319`). En móvil está siempre visible, junto al contenido de la fila. El panel de detalle sí pide confirmación.
*Riesgo:* pérdida irreversible, con subtareas en cascada. *Mejora:* la misma confirmación, o borrado lógico con «Deshacer».

---

## 6. Hallazgos P2

### API y validación

- **P2-01 · Errores 500 por entradas inválidas [V].** `GET /api/tasks?projectId=abc`, `GET /api/v1/runs?taskId=abc`, tarea con proyecto inexistente, identificador de proyecto duplicado y delegación a agente inexistente devuelven 500. `app/api/delegations/[id]/route.ts:28` usa `request.json()` sin capturar errores [E]. *Mejora:* validar parámetros y traducir errores de clave foránea y unicidad a 400/404/409.
- **P2-02 · Aprobación incoherente [V].** Aprobar una delegación hacia un agente inexistente devuelve 500 y deja la aprobación como `approved`. El *payload* editado tampoco se vuelve a validar [E]. *Mejora:* transacción y validación previa.
- **P2-03 · Estados sin máquina de transiciones [E].** «Aprobar» una delegación la devuelve a `pending` sea cual sea su estado (`app/api/delegations/[id]/route.ts:33-36`).
- **P2-04 · Contratos inconsistentes [V].** El patrón de webhook `approval.*` da 422 porque `lib/webhook.ts:106` no incluye `approval`; `whoami`, documentada como sin *scope*, exige `tasks:read`.
- **P2-05 · Parámetros ignorados o incompletos [E].** `updateTask` ignora `parentTaskId` sin avisar; `getSubtasks` devuelve subtareas sin etiquetas ni nombres; `ilike` no escapa `%` ni `_`.
- **P2-06 · Sin comprobación de origen en escrituras con cookie [V].** Una petición con `Origin` ajeno y `Content-Type: text/plain` creó un recurso (201). `SameSite=Lax` frena otros sitios, pero no otros puertos o subdominios del mismo sitio. CORS en `/api/mcp` es `*`. *Mejora:* validar `Origin` y `Content-Type`.

### Estabilidad y operación

- **P2-07 · Webhooks sin garantías [E].** Envío «disparar y olvidar», sin reintentos ni cola; siguen redirecciones; secretos en claro en la base (documentado); sin restricciones de destino (solo los configura el humano). *Mejora:* tabla de entregas con reintentos y registro visible.
- **P2-08 · `npm run db:reset` está roto [V].** `scripts/reset-db.ts` usa `await` de nivel superior y el paquete no declara módulos ES; `tsx` falla al transformar. `scripts/migrate.ts` tiene el mismo patrón y solo funciona empaquetado como ESM (la vía del `Dockerfile`).
- **P2-09 · La restauración puede informar éxito sin restaurar adjuntos [E].** `scripts/restore.sh:104-105` encadena con `&&` bajo `set -e`, y un fallo en el primer comando de la lista no aborta. Las copias van sin cifrar e incluyen *hashes* y secretos. *Mejora:* comprobar cada paso y ensayar la restauración.

### Rendimiento y datos

- **P2-10 · La búsqueda de notas solo mira los primeros 140 caracteres [V].** `lib/domain/notes.ts:132-135`; una palabra posterior dio 0 resultados. La UI filtra igual sobre el extracto. *Mejora:* búsqueda en PostgreSQL sobre el contenido completo.
- **P2-11 · El límite se aplica antes de ordenar por prioridad [V].** `lib/domain/tasks.ts:125` y `:180`: con `limit=2` se omitió la tarea urgente. *Mejora:* ordenar en SQL.
- **P2-12 · Escalado de consultas [E].** Notas: recorrido completo en memoria (hasta 5000), todos los títulos en cada lectura y reconstrucción de todos los enlaces al crear. `activity_log` sin índice por entidad. Listas de tareas sin paginación (tope 500). La actividad filtra «Personas/Agentes» después de limitar a 300 (`activity/page.tsx:137-138`), así que un filtro puede salir vacío habiendo datos.

### Interfaz

- **P2-13 · El editor de notas puede perder texto [E].** El detalle solo se recarga al cambiar de nota (`notes-workspace.tsx:87`) y el autoguardado envía el contenido entero sin versión: lo que un agente añada mientras la nota está abierta se sobrescribe. Además `note-editor.tsx:91` restaura el título enviado al terminar de guardar y puede borrar lo tecleado entretanto. *Mejora:* control de versión (409) y recarga por SSE.
- **P2-14 · Sin estados de error ni de carga [V].** No hay `error.tsx`, `global-error.tsx`, `not-found.tsx` ni `loading.tsx` en `app/`.

### Calidad y pruebas

- **P2-15 · Las zonas de mayor riesgo no tienen pruebas unitarias o de integración [V].** Las 261 pruebas cubren utilidades puras; no hay pruebas de `lib/domain`, rutas API, herramientas MCP ni componentes. `smoke.sh` cubre el camino feliz y no detectó los P0. *Mejora:* matriz de permisos (REST × MCP × autonomía × *lease*) contra PostgreSQL real.
- **P2-16 · Sin CI ni *linter* [V].** No hay flujo de integración, ESLint ni formateador; el código tiene comentarios `eslint-disable` que nada comprueba.
- **P2-17 · Archivos muy grandes y lógica duplicada [V].** `lib/openapi.ts` (1084 líneas, mantenido a mano), `smoke.sh` (944), `task-detail-sheet.tsx` (878), `tools-workspace.ts` (866), `tools-flow.ts` (778), `notes.ts` (743). Hay dos familias de herramientas MCP con operaciones solapadas (`log_run`/`append_log`, `add_artifact`/`attach_artifact`).

---

## 7. Hallazgos P3

- **P3-01 · Documentación desfasada [V].** README y `docs/desarrollo.md` hablan de 191 pruebas y 134 comprobaciones (son 261 y 192); el recuento de *endpoints* no coincide entre secciones del README. `docs/desarrollo.md` indica conectar a `127.0.0.1:5432`, pero `docker-compose.yml` no publica el puerto.
- **P3-02 · Código sin uso [V].** Componente `ComingSoon`, marca `pending` de la barra lateral, `taskMoveSchema` y varias funciones exportadas sin llamadas (`getProjectByIdentifier`, `countActiveRuns`, `countDelegationsByStatus`, `listDelegationsForAgent`, `countOpenTasks`).
- **P3-03 · Comentarios obsoletos [V].** `app/page.tsx` dice que la vista de día llegará en la «Fase 3»; ya existe `/today`.
- **P3-04 · Sesiones caducadas sin purga [E]** y posible carrera en el alta inicial [E]; quien llegue primero a una instalación nueva se queda con ella.
- **P3-05 · No se puede cambiar la contraseña desde la UI [V]** (solo con `scripts/reset-password`).
- **P3-06 · Jerarquía de títulos [V].** Aprobaciones, Agentes, Runs y Actividad muestran dos `h1` y repiten el nombre (barra superior y página). Todas las páginas comparten el `<title>` «AgentDesk», salvo `/docs`.
- **P3-07 · Navegación [E].** El enlace a la tarea desde el diálogo de aprobación lleva a `/tasks` sin abrirla (`approval-dialog.tsx:150`); el resto usa `/tasks?tarea=<id>`.
- **P3-08 · Dependencias menores atrasadas [V]** (ver 3.2).

---

## 8. UI/UX, navegación y consistencia visual

**Fortalezas observadas**

- Estructura coherente en todas las pantallas; barra lateral con tres estados y cajón en móvil.
- Tema claro y oscuro consistentes; sin desbordamientos de página ni botones sin nombre accesible en las 13 pantallas.
- Atajos de teclado, paleta de comandos, enlace «Saltar al contenido», estados vacíos explicativos.
- El Markdown se renderiza como árbol de React, sin `dangerouslySetInnerHTML`.
- El diálogo de aprobación muestra el *payload* exacto.

**Problemas:** P1-12 (colores), P1-13 (borrado), P2-13 (editor de notas), P2-14 (errores y carga), P3-06 y P3-07. Menor: en el tablero móvil solo se ve una columna y parte de la siguiente; funciona con desplazamiento y botón de mover.

---

## 9. Funcionalidades implementadas e incompletas

| Área | Estado |
|---|---|
| Captura rápida, Inbox, Hoy, Próximas | Implementadas |
| Tareas (subtareas, recurrencia, etiquetas), Tablero, Proyectos e hitos | Implementadas; fallos en recurrencia con agentes (P1-08) |
| Notas con wikilinks, importación y exportación | Implementadas; búsqueda limitada (P2-10) |
| Agentes, tokens, delegaciones, runs, artefactos | Implementadas; permisos incompletos (P0, P1) |
| Aprobaciones | **Incompleta:** no se cierra el ciclo aprobar → ejecutar (P1-02, P1-03) |
| Webhooks | Básica, sin reintentos ni historial (P2-07) |
| Actividad | Implementada, sin paginación |
| Etiquetas | Solo creación y asignación; no hay pantalla para renombrar o borrar |
| Decisiones y vistas guardadas | **Solo esquema**, sin lógica ni UI |
| Cambio de contraseña | Sin UI |

---

## 10. Plan propuesto para 0.2.0

**Fase 0 — Antes de desarrollar (P0 y arreglos inmediatos)**

1. Neutralizar los artefactos HTML y añadir CSP (P0-01).
2. Centralizar la política en `lib/domain` y aplicarla a REST y MCP (P0-02, P0-03).
3. Escribir primero las pruebas de la matriz de permisos que hoy fallan (P2-15).
4. Arreglos pequeños de alto valor: `content` de Tailwind (P1-12) y confirmación de borrado (P1-13).

**Fase 1 — Ciclo de vida y seguridad**

5. *Leases* y estados terminales (P1-01, P1-08).
6. Aprobaciones de un solo uso y ejecutables (P1-02, P1-03, P1-04).
7. Propiedad de *runs*, pausa y borrados (P1-05, P1-06, P1-07).
8. SSE, límite de *login* y actualización de Next (P1-09, P1-10, P1-11).

**Fase 2 — Robustez**

9. Errores de API, transacciones, máquinas de estado y comprobación de origen (P2-01 a P2-06).
10. Scripts, restauración, webhooks, búsqueda y orden (P2-07 a P2-12).
11. Editor de notas, pantallas de error, CI y *linter* (P2-13, P2-14, P2-16).

**Fase 3 — Limpieza:** P2-17 y los P3; decidir si `decisions` y `saved_views` se implementan o se eliminan.

**Criterio de salida de 0.2.0:** ninguna operación de agente modifica datos por una vía que no pase por la misma política, y existe una prueba automática por cada P0 y P1.

---

## 11. Mitigación mientras no se corrija

- No abrir con «Ver» artefactos creados por agentes.
- Dar a los agentes los *scopes* mínimos; considerar `tasks:write` como control total sobre las tareas, con independencia de la autonomía.
- No exponer la instancia fuera de una red de confianza.
- Hacer copia de seguridad antes de dejar agentes trabajando sin supervisión.
