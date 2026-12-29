# Rediseño 0.3.0 — Navegación y Knowledge Hub

> **Estado:** la base compiló y pasó las pruebas; el refinado de la interfaz de Notas está sin validar
> (ver «Sin validar»).
> Los vaults, antes «Próximamente», ya funcionan: ver [obsidian.md](obsidian.md). Capturas en
> [`screenshots/0.3.0/`](../screenshots/0.3.0/).

## Navegación global

La barra lateral se sustituye por una barra superior (`components/shell/top-nav.tsx`):
AgentDesk · Inicio · Trabajo · Notas · Agentes · Actividad · buscador · Capturar · Ajustes · usuario.

- Los grupos se definen en `components/shell/nav.ts`.
- El contador de aprobaciones aparece en «Agentes» y en «Aprobaciones».
- En móvil, `mobile-nav.tsx` muestra las mismas secciones en un panel.
- Ninguna ruta cambia. «Tablero» se añade a «Ir a» en la paleta.
- Identidad sin cambios: mismos tokens, colores y logotipo.

## Notas

AgentDesk y los dos vaults comparten marco (`components/notes/knowledge-layout.tsx`): explorador,
contenido y un panel derecho que está cerrado hasta que se pide. Cada lado conserva su lógica. El
selector **AgentDesk · Principal · Descartes**, arriba del explorador, cambia de origen.

| Zona | Contenido |
|---|---|
| Explorador (AgentDesk) | Búsqueda, filtros desplegables (colección, estado, ecosistema, agente, autoría, carpeta, categoría, etiqueta), nueva nota o plantilla, organizar/importar/exportar, bandeja de revisión y un árbol de carpetas con sus notas seguido de todas las notas |
| Explorador (vaults) | Búsqueda en este vault o en ambos, nota o carpeta nueva, propuestas de agentes y árbol de archivos |
| Editor | Pestañas, una barra (ruta, guardado, modo, favorita, panel, más opciones) y el texto |
| Barra de revisión | Estado, aprobar, pedir cambios, descartar (y exportar), exportar; vault, ruta, exportación y sincronización |
| Panel derecho | **Propiedades**, **Actividad** y **Enlaces** |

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
