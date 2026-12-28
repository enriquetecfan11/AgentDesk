# Rediseño 0.3.0 — Navegación y Knowledge Hub

> **Estado:** compila, pasa las pruebas y se ha recorrido en el navegador el explorador de vaults.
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

| Zona | Contenido |
|---|---|
| Explorador | Nueva nota y plantillas, bandeja de revisión, todas, mías, recientes, favoritas, estados, árbol de carpetas, categorías, etiquetas, plantillas, vaults |
| Listado | Búsqueda en título y contenido, filtros, orden, estado, autoría, sincronización, menú contextual |
| Editor | Pestañas, ruta, editar / dividida / vista previa, autoguardado, conflictos, concentración |
| Propiedades | Propiedades, Enlaces, Historial, Revisión, Obsidian |

- **Recientes** son las notas modificadas en los últimos 7 días.
- El menú de la lista no permite aprobar ni pedir cambios: se hace con la nota a la vista.
- Al salir de una nota se guarda lo que el autoguardado aún no había enviado.
- Se recuerdan en el navegador: anchos y plegado de paneles, secciones, carpetas, modo del editor,
  orden, pestañas abiertas y pestaña de propiedades.

### Atajos

| Atajo | Acción |
|---|---|
| `Ctrl/⌘ O` | Abrir una nota por título |
| `Ctrl/⌘ S` | Guardar |
| `Ctrl/⌘ E` · `Ctrl/⌘ ⇧ E` | Editar/vista previa · vista dividida |
| `Ctrl/⌘ .` | Concentración |
| `Ctrl Alt N` · `W` · `←` `→` | Nueva nota · cerrar pestaña · cambiar de pestaña |
| `Ctrl Alt B` · `I` | Explorador · propiedades |

## Persistencia y API

- **Migración `0012_note_favorites`.** Tabla `note_favorites (user_id, note_id)`, solo aditiva. Se
  guarda en el servidor para que las favoritas no dependan del navegador ni del origen. Marcar una
  favorita no cambia la revisión de la nota.
- **API de la interfaz** (sesión): `GET /api/notes` admite `sort`, `favorite=1` y `recent=1`;
  `GET /api/notes/overview` añade `favorites`, `mine`, `recent` y `sync`; `PUT|DELETE
  /api/notes/{id}/favorite`. Son adiciones compatibles.

## Sin validar

Del rediseño, no se han repasado a mano todas las rutas en escritorio, tablet y móvil, ni los
atajos, pestañas y borradores de las notas de AgentDesk.
