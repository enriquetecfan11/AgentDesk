# Changelog

## 0.3.0 — sin publicar

Aplica las migraciones `0012_note_favorites`, `0013_vault_index` y
`0014_mcp_requests` (solo añaden tablas).

### Añadido

- **Registro de peticiones MCP**: cada llamada a una herramienta queda guardada (correcta, denegada
  o con error) y se ve en la ficha del agente, en Actividad.
- **Explorador de vaults** en Notas: los dos vaults como árbol de carpetas, con frontmatter,
  etiquetas, wikilinks, backlinks, adjuntos, búsqueda e historial de versiones.
- Crear, editar, renombrar, mover y eliminar notas y carpetas. Escritura condicionada al contenido
  visto, resolución manual de conflictos y eliminación confirmada hacia `trash/`.
- Indexado incremental en PostgreSQL con el worker existente, sin modificar los archivos.
- REST y MCP para agentes: leer lo compartido y **proponer** cambios que aprueba una persona.
- Pestaña Conexión rediseñada, con dos vías para los agentes (red local y Tailscale):
  `APP_LAN_URL` y `APP_TAILSCALE_URL`.
- `despliegue.sh`: borra los contenedores de la aplicación y su imagen, y vuelve a desplegar.

### Cambiado

- Pulido visual: estados vacíos, de carga y de error comunes (con pantallas de carga, error y
  «no encontrado»), resaltado neutro en botones y menús, botones de borrado en rojo, colores de
  estado más legibles, controles nativos acordes al tema y correcciones en móvil.
- Sistema de diseño (`docs/DESIGN-SYSTEM.md`): tokens de tipografía, espaciado, alturas y radios,
  estados comunes con variantes compactas y azul de texto con contraste AA.
- **Ajustes** rediseñado: menú lateral y secciones independientes (General, Apariencia, Obsidian,
  Webhooks, Integraciones e Instalación). Obsidian se divide en Configuración, Reglas,
  Sincronización e Historial, con estado de guardado visible.
- Navegación global en una barra superior compacta, en lugar de la barra lateral: Inicio,
  Proyectos (con Tareas y Tablero), Notas y Agentes (con Aprobaciones y Runs).
- **Inicio** es la página principal (`/`), a pantalla completa: «Mi trabajo» (pestañas Hoy,
  Próximas e Inbox), «Requiere atención» (aprobaciones, conflictos, propuestas y notas) y Agentes,
  con la actividad reciente y la observabilidad debajo. En escritorio cabe en la pantalla sin
  scroll global. Inbox, Hoy, Próximas y Actividad conservan sus rutas.
- Notas rediseñada: explorador, listado, editor con pestañas y vista dividida, y panel de
  propiedades por pestañas. Favoritas por usuario y orden por título, creación o modificación.
- Notas y los dos vaults comparten un marco de explorador, editor y panel derecho opcional
  (Propiedades, Actividad y Enlaces). Carpetas y notas van en un único explorador y los filtros en un
  desplegable. La revisión se hace sobre la nota eligiendo el destino (AgentDesk o un vault), con la
  ubicación real y la sincronización a la vista. Favoritas y Recientes son accesos rápidos.
- Un archivo dentro de `trash/` deja de representar a su nota sincronizada.
- Agentes: listado compacto por ecosistemas con filtros, contadores y acciones por agente; ficha con
  pestañas Resumen, Conexión, Permisos, Actividad y Ajustes. Habilitado, acceso autorizado y
  credenciales activas se muestran por separado.
- El botón «Capturar» pasa a ser «+ Crear» (captura rápida, tarea, nota, proyecto y agente).
- La captura rápida tiene su propio modal, con lo entendido campo a campo.

- Aprobaciones: listado compacto con panel de detalle, filtros por estado y agente, argumentos
  legibles, JSON plegable y aprobar, editar o rechazar a la vista.
- Runs: consola con estados, búsqueda y filtros; detalle con pestañas Resumen, Logs, Artefactos y
  Actividad.
- Enlaces entre agentes, tareas, aprobaciones y ejecuciones.
- Inbox, Hoy y Próximas: listas compactas con acciones rápidas y menú por tarea; Hoy separa vencidas,
  en curso, pendientes y completadas hoy; Próximas lista por fechas junto a un calendario compacto.
  El detalle es un panel lateral plegable en pantallas anchas.
- Tareas: listado compacto por estado, filtros en un desplegable (estado, prioridad, responsable y
  proyecto), responsable con icono de persona o agente y detalle en panel lateral.
- Tablero: columnas más ligeras y una tarjeta única con menú de acciones; el arrastre no cambia.
- Proyectos: listado en filas con filtro por estado; ficha con pestañas Resumen, Tareas, Tablero,
  Notas y Actividad.
- Formularios de tarea y proyecto más compactos.
- La caja de captura de Inbox y Hoy se sustituye por el botón que abre la captura rápida, que desde
  Inicio ya no cambia de página al guardar.

### Corregido

- El build de producción de la versión rediseñada fallaba en la comprobación de tipos.
- En Tareas, el selector de orden no afectaba a la vista de lista.

## 0.2.0 — 2026-12-28

Actualizar desde 0.1.0: **lee antes [docs/actualizacion.md](docs/actualizacion.md)**.

### Cambios incompatibles

- Solo Mara, Arvis, Atlas, Pixel y Max tienen acceso directo por MCP/API. Los tokens de cualquier
  otro agente dejan de funcionar tras actualizar, hasta que una persona le active el acceso.
- Los scopes `notes:read` y `notes:write` se sustituyen por permisos granulares. Los tokens
  existentes se ajustan sin ampliar su alcance y no incluyen `notes:submit` ni `notes:history`.
- Los agentes no pueden aprobar, exportar, eliminar notas ni cambiar permisos o visibilidad.
- Las notas existentes quedan como borradores privados, sin aprobar.
- Reemplazar una nota exige `expectedRevision`.
- Cambian las respuestas de varias herramientas MCP (ver
  [docs/integraciones.md](docs/integraciones.md#cambios-incompatibles)).

### Añadido

- Grupos de agentes y registro inicial de diez agentes.
- Permisos por agente y visibilidad por nota (privada, compartida, workspace).
- Ciclo editorial con revisión humana, comentarios, historial de versiones y control de
  concurrencia; autoría declarada separada de la autenticada.
- MCP y REST adaptados: envío a revisión, comentarios, historial, errores estructurados y
  búsqueda de texto completo en PostgreSQL.
- Carpetas jerárquicas, categorías, etiquetas con alias y plantillas.
- Integración bidireccional con Obsidian mediante un worker aparte, desactivada por defecto.
- Guía de despliegue ([DESPLIEGUE.md](DESPLIEGUE.md)) y capturas de la interfaz
  ([screenshots/](screenshots/README.md)).

### Corregido (auditoría final)

- `append_note` simultáneos sobre una nota nueva ya no fallan ni pierden texto.
- Un nombre o identificador repetido (grupos, proyectos) responde 409 y no 500.
- En móvil, el enlace a una nota la abre (antes mostraba la lista) y el título de las
  aprobaciones vuelve a leerse.
- La ficha de agente ya no dice que enviar a revisión y ver el historial no tienen operaciones.
- Obsidian: se detecta un cambio del mismo tamaño hecho justo después de una revisión, y
  «Sincronizar» reintenta si el archivo aún se está escribiendo.
- `restore.sh` detiene el worker de Obsidian mientras restaura.

### Seguridad

- Next.js 16.4.6 y actualización de `semver`. Quedan avisos moderados en `drizzle-kit`, una
  herramienta de desarrollo que no forma parte de la imagen.

## 0.1.0

Primera versión: proyectos, tareas, notas en Markdown, agentes con API REST y MCP,
aprobaciones, webhooks y copias de seguridad.
