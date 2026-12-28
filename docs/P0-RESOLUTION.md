# Resolución de los P0 de la auditoría

- **Fecha:** 28-12-2026
- **Base:** `a2464f8`. **Rama:** `main` (por indicación del usuario). Sin push ni despliegue.
- **Commits:** `fa67abf` (P0-01), `47b8c81` (P0-02) y los dos siguientes (P0-03 y esta documentación).

> **Lo más importante:** las correcciones están probadas con la capa de datos **simulada en memoria**.
> **No se ha ejecutado nada contra PostgreSQL**: ni las consultas nuevas, ni las migraciones 0004 y
> 0005, ni `scripts/smoke.sh`. Queda pendiente de tu prueba (ver «Cómo probarlo»).

## Resultados

| Comprobación | Resultado |
|---|---|
| `tsc --noEmit` | ✅ sin errores |
| `vitest run` | ✅ 20 archivos, 319 pruebas (antes: 17 y 261) |
| `next build` | ✅ al segundo intento (ver nota) |
| Nonce de la CSP en `/docs` con `next start` | ✅ 24 scripts, ninguno sin nonce (hecho tras P0-01) |
| Pruebas contra PostgreSQL | ❌ no ejecutadas |
| Migraciones 0004 y 0005 | ❌ generadas, no aplicadas |
| `scripts/smoke.sh` (con comprobaciones nuevas) | ❌ no ejecutado; solo revisada la sintaxis |
| Navegador (CSP en las pantallas, botón «Ver») | ❌ no ejecutado |
| Docker | ❌ no disponible |

El primer intento de `next build` se detiene con un aviso de Next 16.4.2: esa versión tiene
vulnerabilidades conocidas (P1-11). Al repetir, compila. No se ha actualizado.

Las pruebas corrieron en Node 26; el `Dockerfile` usa Node 22.

## Evidencias: rojo antes, verde después

Cada bloque se escribió y ejecutó contra el código sin corregir.

| P0 | Prueba | Antes | Después | Ejemplo del fallo original |
|---|---|---|---|---|
| 01 | `tests/p0-01-artifacts.test.ts` | 24 fallan | todas pasan | un artefacto `text/html` salía como `text/html; charset=utf-8` |
| 02 | `tests/p0-02-authorization.test.ts` | 18 fallan, 2 pasan | 20 pasan | `PATCH` en `suggest_only` se aplicaba sin aprobación |
| 03 | `tests/p0-03-delegations.test.ts` | 9 fallan, 3 pasan | 12 pasan | una delegación sin aprobar se podía completar |

Las pruebas llaman a los handlers REST y a las herramientas MCP reales; `tests/fake-domain.ts`
sustituye solo los módulos que hablan con la base.

## Cambios

### P0-01 — XSS
- `lib/artifact-safety.ts`: solo el texto pasivo se muestra en el navegador, como `text/plain`. El
  resto se descarga. Todas las respuestas llevan `nosniff` y CSP con `sandbox`.
- `lib/mime.ts`: se rechazan tipos MIME mal formados.
- `proxy.ts`: CSP con nonce para las páginas.
- Cubre también los artefactos ya guardados, porque se decide al servirlos.

### P0-02 — Autorización
- `lib/domain/authorization.ts` es la única política para REST y MCP.
- Un agente no amplía su autonomía, no toca tareas ni runs ajenos, no asigna trabajo a otro agente y
  no borra notas que no ha escrito. Borrar una tarea pide siempre aprobación.
- Aprobaciones de un solo uso (`approvals.consumed_at`, migración 0004), ligadas a los argumentos
  exactos. Herramienta nueva `consume_approval` para acciones externas.
- `scripts/task-runner.mjs` usa la aprobación más reciente sin gastar.

### P0-03 — Delegaciones
- Pedir una delegación solo crea una aprobación. Al aprobarla se valida el destino y se crea en la
  misma transacción.
- Máquina de estados en `lib/agent-flow/delegation.ts`, aplicada a REST, MCP, rutas humanas y runs.
- Un run terminado no se reabre.
- Migración 0005: las delegaciones abiertas creadas por agentes pasan a requerir tu aprobación.

## Cambios de contrato

| Antes | Ahora |
|---|---|
| `POST /api/v1/delegations` → `201` con la delegación | `202` pendiente; `taskId` obligatorio; `requiresApproval` se ignora |
| `PATCH`/`DELETE`/`POST` de tareas siempre se aplicaban | pueden responder `202` (retenida) o `403` |
| `DELETE /api/v1/tasks/:id` borraba al momento | siempre `202` primero |
| Delegación `pending → completed` | `409`: hay que pasar por `in_progress` |
| `update_task` (MCP) admitía `autonomy` | retirado del esquema |
| Artefactos HTML o SVG se veían en el navegador | se descargan |

**Atención a los agentes que solo usan REST:** no hay endpoint REST para reclamar tareas. Solo
podrán modificar las que ya tengan asignadas; para las demás (incluidas las que les deleguen) deben
usar `claim_task` por MCP.

## Cómo probarlo sin tocar tu instalación

Las migraciones se aplican solas al arrancar y la 0005 cambia datos. Usa un proyecto de Compose
aparte, con volúmenes propios:

```bash
APP_PORT=3100 APP_BASE_URL=http://<tu-ip>:3100 docker compose -p agentdesk-p0 up -d --build
APP_BASE_URL=http://<tu-ip>:3100 ./scripts/smoke.sh
docker compose -p agentdesk-p0 down -v
```

Ese `--build` reescribe la imagen `agentdesk:latest`: el siguiente `up` de tu instalación normal
usará este código. Antes, haz copia con `./scripts/backup.sh`.

Sin Docker, las pruebas de webhooks del smoke fallan porque `host.docker.internal` no existe.

A mano, en el navegador: recorre las pantallas y `/docs` con la consola abierta (no debe haber
violaciones de CSP) y pulsa «Ver» en un artefacto.

## Riesgos pendientes

**De esta corrección**
- Sin verificar contra la base: el consumo atómico, la guarda de `claim_task`, la reutilización de
  pendientes, la transacción de `decideApproval` y las dos migraciones.
- La aprobación se gasta antes de ejecutar: si la ejecución falla, hay que pedirla otra vez.
- Entre comprobar el permiso y escribir la tarea no hay bloqueo; otro agente podría reclamarla en
  medio.
- Dos peticiones idénticas simultáneas pueden crear dos aprobaciones pendientes.
- `consume_approval` depende de que el agente la llame: AgentDesk no ejecuta las acciones externas.
- Las aprobaciones concedidas antes de la migración podrán usarse una vez hasta que caduquen.
- La CSP permite estilos en línea e imágenes de cualquier origen (las notas las incrustan). `/docs`
  carga Swagger desde unpkg sin comprobación de integridad.

**Hallazgos no abordados**
- Un agente aún puede **reemplazar el contenido de tus notas** (P1-06); solo se ha protegido el
  borrado.
- Crear proyectos, comentar en cualquier tarea y pedir aprobaciones sin límite siguen libres.
- P1-01 (tareas cerradas que se reabren), P1-07 (agente pausado), P1-08 (recurrentes), P1-09 (SSE),
  P1-10 (límite de login), P1-11 (Next.js) y P2-06 (comprobación de origen).
