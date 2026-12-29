# Capturas de AgentDesk 0.3.0

138 capturas de la interfaz a **1440×900**, tema oscuro salvo las dos de tema claro, tomadas el 29 de diciembre de 2026 sobre el commit `6f1376d`.

## Cómo se tomaron

- Sobre la instancia en marcha, con datos ficticios creados para la ocasión y borrados después. Los registros reales se filtraron de las respuestas antes de pintarlas.
- Nombre, correo, direcciones IP y URL están sustituidos por valores de ejemplo, y los contadores ajustados a los datos ficticios. El valor del token recién creado está tapado.
- Lo marcado como **(simulado)** son pantallas reales alimentadas con respuestas de ejemplo en el navegador: no se leyó ni se escribió ningún vault.
- El Chromium usado no trae el idioma español para los controles nativos: las fechas y horas de los campos salen como `mm/dd/yyyy` y `AM/PM`. No es un fallo de la aplicación.

## Sin capturar

- Alta del primer usuario y estados vacíos de Inbox, proyectos, notas, runs y aprobaciones: exigen una instalación sin datos.
- Vistas móviles.

## Posibles problemas detectados

### Funcionales

1. El botón **Editar** de un webhook no abre el formulario: se pasa como disparador sin nada que abra el diálogo (`components/webhooks/webhooks-settings.tsx`). [Captura](05-ajustes/07-webhook-boton-editar-no-abre.png)
2. **Revocar** un token lo revoca al primer clic, sin confirmación. [Captura](04-agentes/15-token-revocado-sin-confirmacion.png)
3. Los logs de un run enviados en un mismo lote se muestran en un orden distinto al de envío. [Captura](04-agentes/32-run-logs.png)

### Visuales

4. El diálogo de atajos de teclado se desborda por la derecha y las teclas quedan cortadas. [Captura](06-global/13-atajos-de-teclado.png)
5. La referencia de la API en tema oscuro tiene texto casi ilegible (descripción y rutas). [Captura](05-ajustes/09-referencia-api.png)
6. El borde de foco del campo de la paleta de comandos queda recortado por arriba. [Captura](06-global/10-busqueda-paleta-de-comandos.png)
7. Al rechazar sin motivo, el aviso emergente tapa los botones de decisión. [Captura](04-agentes/22-aprobacion-rechazar.png)
8. El menú de plantillas de nota nueva obliga a desplazarse aunque queda sitio en pantalla. [Captura](03-notas/18-nota-nueva-formulario.png)

### Textos y coherencia

9. El mismo estado se llama «Necesita aprobación» en Tareas y «En revisión» en los tableros. [Lista](02-proyectos/08-proyecto-tareas.png) · [Tablero](02-proyectos/09-proyecto-tablero.png)
10. La actividad muestra `webhook.created` sin traducir. [Captura](01-inicio/10-actividad.png)
11. En un comentario, la actividad pone el texto del comentario donde va el título de la tarea. [Captura](02-proyectos/11-proyecto-actividad.png)
12. La página 404 está en inglés. [Captura](06-global/14-pagina-no-encontrada.png)
13. La descripción de una tarea se ve como Markdown sin interpretar. [Captura](02-proyectos/18-tarea-detalle-panel.png)
14. La vista previa de la captura rápida muestra la fecha como `2026-12-30`. [Captura](06-global/09-captura-rapida-con-vista-previa.png)
15. «Nueva nota» en un vault repite el texto de mover («Los enlaces de otras notas no se reescriben»). [Captura](03-notas/50-vault-nueva-nota-dialogo.png)
16. El botón de eliminar es rojo en proyectos y webhooks, pero no en agentes ni en archivos del vault. [Agente](04-agentes/12-ficha-confirmar-eliminacion.png) · [Vault](03-notas/47-vault-confirmar-eliminacion.png)
17. Los ejemplos de los campos usan nombres propios («Mara OS», «Wazuh triage»). [Captura](04-agentes/05-agente-nuevo-formulario.png)

## Índice

### Inicio

| Archivo | Qué muestra |
|---|---|
| [01-mission-control.png](01-inicio/01-mission-control.png) | Mission Control |
| [02-mission-control-proximas.png](01-inicio/02-mission-control-proximas.png) | Mission Control, pestaña «Próximas» |
| [03-mission-control-inbox.png](01-inicio/03-mission-control-inbox.png) | Mission Control, pestaña «Inbox» |
| [04-mission-control-panel-de-tarea.png](01-inicio/04-mission-control-panel-de-tarea.png) | Mission Control con el panel lateral de una tarea |
| [05-inbox.png](01-inicio/05-inbox.png) | Inbox |
| [06-inbox-panel-de-tarea.png](01-inicio/06-inbox-panel-de-tarea.png) | Inbox con el panel de tarea |
| [07-hoy.png](01-inicio/07-hoy.png) | Hoy |
| [08-hoy-menu-de-tarea.png](01-inicio/08-hoy-menu-de-tarea.png) | Hoy, menú de una tarea |
| [09-proximas.png](01-inicio/09-proximas.png) | Próximas: calendario y lista |
| [10-actividad.png](01-inicio/10-actividad.png) | Actividad del workspace |
| [11-observabilidad-runs-fallidos.png](01-inicio/11-observabilidad-runs-fallidos.png) | Observabilidad: runs fallidos |

### Proyectos y tareas

| Archivo | Qué muestra |
|---|---|
| [01-proyectos-lista.png](02-proyectos/01-proyectos-lista.png) | Listado de proyectos |
| [02-proyectos-filtro-en-pausa.png](02-proyectos/02-proyectos-filtro-en-pausa.png) | Proyectos en pausa |
| [03-proyecto-menu-acciones.png](02-proyectos/03-proyecto-menu-acciones.png) | Menú de un proyecto |
| [04-proyecto-nuevo-formulario.png](02-proyectos/04-proyecto-nuevo-formulario.png) | Formulario de proyecto nuevo |
| [05-proyecto-editar-formulario.png](02-proyectos/05-proyecto-editar-formulario.png) | Formulario de edición |
| [06-proyecto-confirmar-eliminacion.png](02-proyectos/06-proyecto-confirmar-eliminacion.png) | Confirmación de borrado |
| [07-proyecto-resumen.png](02-proyectos/07-proyecto-resumen.png) | Proyecto: resumen e hitos |
| [08-proyecto-tareas.png](02-proyectos/08-proyecto-tareas.png) | Proyecto: tareas |
| [09-proyecto-tablero.png](02-proyectos/09-proyecto-tablero.png) | Proyecto: tablero |
| [10-proyecto-notas.png](02-proyectos/10-proyecto-notas.png) | Proyecto: notas |
| [11-proyecto-actividad.png](02-proyectos/11-proyecto-actividad.png) | Proyecto: actividad |
| [12-tareas-lista.png](02-proyectos/12-tareas-lista.png) | Tareas en lista |
| [13-tareas-desplegable-filtrar.png](02-proyectos/13-tareas-desplegable-filtrar.png) | Desplegable «Filtrar» |
| [14-tareas-desplegable-ordenar.png](02-proyectos/14-tareas-desplegable-ordenar.png) | Desplegable de ordenación |
| [15-tareas-busqueda.png](02-proyectos/15-tareas-busqueda.png) | Búsqueda de tareas |
| [16-tareas-busqueda-sin-resultados.png](02-proyectos/16-tareas-busqueda-sin-resultados.png) | Búsqueda sin resultados |
| [17-tarea-nueva-formulario.png](02-proyectos/17-tarea-nueva-formulario.png) | Formulario de tarea nueva |
| [18-tarea-detalle-panel.png](02-proyectos/18-tarea-detalle-panel.png) | Panel de detalle de tarea |
| [19-tarea-detalle-panel-comentarios.png](02-proyectos/19-tarea-detalle-panel-comentarios.png) | Panel de detalle desplazado: subtareas y comentarios |
| [20-tarea-menu-acciones.png](02-proyectos/20-tarea-menu-acciones.png) | Menú de acciones de una tarea |
| [21-tareas-vista-tablero.png](02-proyectos/21-tareas-vista-tablero.png) | Tareas en vista tablero |
| [22-tablero.png](02-proyectos/22-tablero.png) | Tablero por proyectos |
| [23-tablero-menu-de-tarjeta.png](02-proyectos/23-tablero-menu-de-tarjeta.png) | Menú de una tarjeta |
| [24-tablero-desplegable-filtrar.png](02-proyectos/24-tablero-desplegable-filtrar.png) | Filtro del tablero |
| [25-tablero-panel-de-tarea.png](02-proyectos/25-tablero-panel-de-tarea.png) | Tablero con panel de tarea |

### Notas y vaults

| Archivo | Qué muestra |
|---|---|
| [01-editor-vista-previa.png](03-notas/01-editor-vista-previa.png) | Editor: vista previa |
| [02-editor-edicion.png](03-notas/02-editor-edicion.png) | Editor: edición |
| [03-editor-vista-dividida.png](03-notas/03-editor-vista-dividida.png) | Editor: vista dividida |
| [04-nota-propiedades-y-enlaces.png](03-notas/04-nota-propiedades-y-enlaces.png) | Panel de propiedades |
| [05-nota-panel-actividad-timeline.png](03-notas/05-nota-panel-actividad-timeline.png) | Panel de actividad (timeline) y comentarios |
| [06-nota-panel-enlaces.png](03-notas/06-nota-panel-enlaces.png) | Panel de enlaces y backlinks |
| [07-nota-acceso-y-visibilidad-dialogo.png](03-notas/07-nota-acceso-y-visibilidad-dialogo.png) | Diálogo de acceso y visibilidad |
| [10-nota-menu-mas-opciones.png](03-notas/10-nota-menu-mas-opciones.png) | Menú de opciones de la nota |
| [11-nota-menu-acciones-de-revision.png](03-notas/11-nota-menu-acciones-de-revision.png) | Menú de acciones de revisión |
| [12-revision-pendiente.png](03-notas/12-revision-pendiente.png) | Nota pendiente de revisión |
| [13-revision-en-curso.png](03-notas/13-revision-en-curso.png) | Nota en revisión |
| [14-revision-cambios-solicitados.png](03-notas/14-revision-cambios-solicitados.png) | Cambios solicitados |
| [15-revision-pedir-cambios-formulario.png](03-notas/15-revision-pedir-cambios-formulario.png) | Formulario «Pedir cambios» |
| [16-nota-archivada.png](03-notas/16-nota-archivada.png) | Nota archivada |
| [17-bandeja-de-revision.png](03-notas/17-bandeja-de-revision.png) | Bandeja de revisión |
| [18-nota-nueva-formulario.png](03-notas/18-nota-nueva-formulario.png) | Nota nueva y plantillas |
| [19-explorador-filtros.png](03-notas/19-explorador-filtros.png) | Filtros del explorador |
| [20-explorador-menu-organizar-importar-exportar.png](03-notas/20-explorador-menu-organizar-importar-exportar.png) | Menú organizar, importar y exportar |
| [21-explorador-busqueda.png](03-notas/21-explorador-busqueda.png) | Búsqueda de notas |
| [22-explorador-busqueda-sin-resultados.png](03-notas/22-explorador-busqueda-sin-resultados.png) | Búsqueda sin resultados |
| [23-explorador-carpetas-desplegadas.png](03-notas/23-explorador-carpetas-desplegadas.png) | Carpetas desplegadas |
| [24-organizar-dialogo.png](03-notas/24-organizar-dialogo.png) | Organizar: carpetas |
| [25-organizar-categorias.png](03-notas/25-organizar-categorias.png) | Organizar: categorías |
| [26-organizar-etiquetas.png](03-notas/26-organizar-etiquetas.png) | Organizar: etiquetas |
| [27-organizar-plantillas.png](03-notas/27-organizar-plantillas.png) | Organizar: plantillas |
| [28-importar-vault-dialogo.png](03-notas/28-importar-vault-dialogo.png) | Importar vault |
| [30-exportacion-destino-desplegable.png](03-notas/30-exportacion-destino-desplegable.png) | Desplegable de destino de exportación |
| [31-exportacion-a-vault-principal.png](03-notas/31-exportacion-a-vault-principal.png) | Exportación al vault principal |
| [32-obsidian-vincular-archivo.png](03-notas/32-obsidian-vincular-archivo.png) | Vincular un archivo existente (simulado) |
| [33-obsidian-nota-sincronizada.png](03-notas/33-obsidian-nota-sincronizada.png) | Nota sincronizada con Obsidian (simulado) |
| [34-conflicto-nota-obsidian.png](03-notas/34-conflicto-nota-obsidian.png) | Nota en conflicto (simulado) |
| [35-conflicto-resolver-dialogo.png](03-notas/35-conflicto-resolver-dialogo.png) | Resolver conflicto (simulado) |
| [40-vault-explorador-y-nota.png](03-notas/40-vault-explorador-y-nota.png) | Vault: explorador y nota (simulado) |
| [41-vault-edicion.png](03-notas/41-vault-edicion.png) | Vault: edición (simulado) |
| [42-vault-conflicto-de-edicion.png](03-notas/42-vault-conflicto-de-edicion.png) | Vault: conflicto de edición (simulado) |
| [43-vault-propiedades.png](03-notas/43-vault-propiedades.png) | Vault: propiedades (simulado) |
| [44-vault-historial-timeline.png](03-notas/44-vault-historial-timeline.png) | Vault: historial (simulado) |
| [45-vault-acceso-de-agentes.png](03-notas/45-vault-acceso-de-agentes.png) | Vault: acceso de agentes (simulado) |
| [46-vault-menu-archivo.png](03-notas/46-vault-menu-archivo.png) | Vault: menú del archivo (simulado) |
| [47-vault-confirmar-eliminacion.png](03-notas/47-vault-confirmar-eliminacion.png) | Vault: confirmar eliminación (simulado) |
| [48-vault-mover-renombrar.png](03-notas/48-vault-mover-renombrar.png) | Vault: mover o renombrar (simulado) |
| [49-vault-menu-nueva-nota.png](03-notas/49-vault-menu-nueva-nota.png) | Vault: menú de creación (simulado) |
| [50-vault-nueva-nota-dialogo.png](03-notas/50-vault-nueva-nota-dialogo.png) | Vault: nota nueva (simulado) |
| [51-vault-filtros-de-busqueda.png](03-notas/51-vault-filtros-de-busqueda.png) | Vault: alcance de la búsqueda (simulado) |
| [52-vault-busqueda.png](03-notas/52-vault-busqueda.png) | Vault: resultados de búsqueda (simulado) |
| [53-vault-propuestas.png](03-notas/53-vault-propuestas.png) | Propuestas de agentes (simulado) |
| [54-vault-descartes.png](03-notas/54-vault-descartes.png) | Vault de descartes (simulado) |

### Agentes, aprobaciones y runs

| Archivo | Qué muestra |
|---|---|
| [01-agentes-listado.png](04-agentes/01-agentes-listado.png) | Listado agrupado |
| [02-agentes-filtro-desplegable.png](04-agentes/02-agentes-filtro-desplegable.png) | Desplegable de ecosistema |
| [03-agentes-menu-acciones.png](04-agentes/03-agentes-menu-acciones.png) | Menú de un agente |
| [04-grupos-dialogo.png](04-agentes/04-grupos-dialogo.png) | Grupos de agentes |
| [05-agente-nuevo-formulario.png](04-agentes/05-agente-nuevo-formulario.png) | Formulario de agente nuevo |
| [06-ficha-resumen.png](04-agentes/06-ficha-resumen.png) | Ficha: resumen |
| [07-ficha-conexion.png](04-agentes/07-ficha-conexion.png) | Ficha: conexión |
| [08-ficha-conexion-tokens.png](04-agentes/08-ficha-conexion-tokens.png) | Ficha: conexión, bloques de configuración |
| [09-ficha-permisos.png](04-agentes/09-ficha-permisos.png) | Ficha: permisos y scopes |
| [10-ficha-actividad.png](04-agentes/10-ficha-actividad.png) | Ficha: actividad |
| [11-ficha-ajustes.png](04-agentes/11-ficha-ajustes.png) | Ficha: ajustes |
| [12-ficha-confirmar-eliminacion.png](04-agentes/12-ficha-confirmar-eliminacion.png) | Confirmar borrado de agente |
| [13-token-nuevo-formulario.png](04-agentes/13-token-nuevo-formulario.png) | Formulario de token |
| [14-token-creado-valor-oculto.png](04-agentes/14-token-creado-valor-oculto.png) | Token creado (valor ocultado) |
| [15-token-revocado-sin-confirmacion.png](04-agentes/15-token-revocado-sin-confirmacion.png) | Token revocado al primer clic |
| [16-delegar-tarea-formulario.png](04-agentes/16-delegar-tarea-formulario.png) | Delegar trabajo |
| [20-aprobaciones-pendientes.png](04-agentes/20-aprobaciones-pendientes.png) | Aprobaciones pendientes |
| [21-aprobacion-detalle.png](04-agentes/21-aprobacion-detalle.png) | Detalle de aprobación |
| [22-aprobacion-rechazar.png](04-agentes/22-aprobacion-rechazar.png) | Rechazo sin motivo: aviso |
| [23-aprobaciones-rechazadas.png](04-agentes/23-aprobaciones-rechazadas.png) | Aprobaciones rechazadas |
| [24-aprobacion-editar-parametros.png](04-agentes/24-aprobacion-editar-parametros.png) | Editar los argumentos antes de aprobar |
| [30-runs-listado.png](04-agentes/30-runs-listado.png) | Listado de runs |
| [31-run-resumen.png](04-agentes/31-run-resumen.png) | Run: resumen |
| [32-run-logs.png](04-agentes/32-run-logs.png) | Run: logs |
| [33-run-artefactos.png](04-agentes/33-run-artefactos.png) | Run: artefactos |
| [34-run-actividad.png](04-agentes/34-run-actividad.png) | Run: actividad |
| [35-run-fallido.png](04-agentes/35-run-fallido.png) | Run fallido |
| [36-run-en-ejecucion.png](04-agentes/36-run-en-ejecucion.png) | Run en ejecución |

### Ajustes e integraciones

| Archivo | Qué muestra |
|---|---|
| [01-ajustes-usuario-y-contenido.png](05-ajustes/01-ajustes-usuario-y-contenido.png) | Usuario, contenido y Obsidian (Obsidian simulado) |
| [02-ajustes-obsidian.png](05-ajustes/02-ajustes-obsidian.png) | Reglas de Obsidian, webhooks (Obsidian simulado) |
| [03-ajustes-obsidian-desplegable-regla.png](05-ajustes/03-ajustes-obsidian-desplegable-regla.png) | Desplegable de categoría de una regla (simulado) |
| [04-ajustes-obsidian-operaciones-e-historial.png](05-ajustes/04-ajustes-obsidian-operaciones-e-historial.png) | Operaciones e historial de Obsidian (simulado) |
| [05-ajustes-webhooks-e-instalacion.png](05-ajustes/05-ajustes-webhooks-e-instalacion.png) | Webhooks e instalación |
| [06-webhook-nuevo-formulario.png](05-ajustes/06-webhook-nuevo-formulario.png) | Formulario de webhook nuevo |
| [07-webhook-boton-editar-no-abre.png](05-ajustes/07-webhook-boton-editar-no-abre.png) | El botón «Editar» de un webhook no abre nada |
| [08-webhook-confirmar-eliminacion.png](05-ajustes/08-webhook-confirmar-eliminacion.png) | Confirmar borrado de webhook |
| [09-referencia-api.png](05-ajustes/09-referencia-api.png) | Referencia de la API |

### Navegación y elementos globales

| Archivo | Qué muestra |
|---|---|
| [01-navegacion-menu-proyectos.png](06-global/01-navegacion-menu-proyectos.png) | Menú Proyectos |
| [02-navegacion-menu-agentes.png](06-global/02-navegacion-menu-agentes.png) | Menú Agentes |
| [03-menu-usuario-y-tema.png](06-global/03-menu-usuario-y-tema.png) | Menú de usuario y selector de tema |
| [04-menu-crear.png](06-global/04-menu-crear.png) | Menú Crear |
| [05-crear-tarea-modal.png](06-global/05-crear-tarea-modal.png) | Modal de tarea |
| [06-crear-proyecto-modal.png](06-global/06-crear-proyecto-modal.png) | Modal de proyecto |
| [07-crear-agente-modal.png](06-global/07-crear-agente-modal.png) | Modal de agente |
| [08-captura-rapida.png](06-global/08-captura-rapida.png) | Captura rápida |
| [09-captura-rapida-con-vista-previa.png](06-global/09-captura-rapida-con-vista-previa.png) | Captura rápida con vista previa |
| [10-busqueda-paleta-de-comandos.png](06-global/10-busqueda-paleta-de-comandos.png) | Paleta de comandos |
| [11-busqueda-con-resultados.png](06-global/11-busqueda-con-resultados.png) | Búsqueda con resultados |
| [12-busqueda-sin-resultados.png](06-global/12-busqueda-sin-resultados.png) | Búsqueda sin resultados |
| [13-atajos-de-teclado.png](06-global/13-atajos-de-teclado.png) | Atajos de teclado |
| [14-pagina-no-encontrada.png](06-global/14-pagina-no-encontrada.png) | Página no encontrada |
| [15-tema-claro-inicio.png](06-global/15-tema-claro-inicio.png) | Tema claro: Inicio |
| [16-tema-claro-tareas.png](06-global/16-tema-claro-tareas.png) | Tema claro: Tareas |
| [17-acceso-inicio-de-sesion.png](06-global/17-acceso-inicio-de-sesion.png) | Inicio de sesión |
| [18-acceso-error-de-credenciales.png](06-global/18-acceso-error-de-credenciales.png) | Error de credenciales |
