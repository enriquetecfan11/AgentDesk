# Integración con Obsidian

Dos cosas, ambas desactivadas por defecto y atendidas por el mismo worker:

- **Explorador de vaults** (Notas → Vaults): indexa los dos vaults y permite trabajar con sus
  archivos.
- **Notas sincronizadas**: las notas de AgentDesk **vinculadas** a un archivo, con su ciclo
  editorial.

Git sigue siendo independiente: AgentDesk no ejecuta Git ni toca `.git`.

## Explorador de vaults

El Markdown es la fuente de verdad. PostgreSQL guarda una copia indexada (texto, etiquetas,
enlaces), el acceso de los agentes y el historial. **Indexar no escribe nada**: no se añaden
identificadores ni se cambia el frontmatter.

- **Indexado incremental:** un archivo se vuelve a leer solo si cambian su tamaño o sus fechas.
  Se revisa con el intervalo de Ajustes (60 s por defecto) y tras cada operación.
- **Se muestran:** carpetas, notas `.md`, adjuntos, frontmatter, etiquetas (del frontmatter y
  `#en-el-texto`), `[[wikilinks]]`, `![[incrustados]]`, enlaces relativos y backlinks.
- **Búsqueda:** texto completo, o `#etiqueta`.
- **Crear, editar, renombrar y mover** notas y carpetas. Se edita el archivo entero, frontmatter
  incluido; los finales de línea y el BOM se conservan. Los enlaces de otras notas no se reescriben
  al renombrar.
- **Eliminar** pide confirmación y **mueve a `trash/`** del mismo vault. Solo lo que ya está en
  `trash/` se borra del disco, y una carpeta con archivos ocultos o enlaces no se borra.
- **Conflictos:** cada escritura exige el contenido que viste. Si el archivo cambió, no se escribe
  nada y eliges: descartar lo tuyo, sobrescribir o guardarlo como copia.
- **Historial:** cada contenido observado de una nota queda como versión, también las de un archivo
  borrado fuera («Desaparecidos del disco» → Recuperar).
- **Renombrados externos:** se reconocen por contenido idéntico (o mismo tamaño y fecha en un
  adjunto) y conservan identidad, acceso e historial. Si a la vez cambia el texto, es un archivo
  nuevo y privado.
- **Adjuntos:** se copian a la base solo cuando alguien los abre (máximo 10 MB).

### Agentes

Todo archivo es **privado**. Una persona puede ponerlo en *workspace* o compartirlo con agentes
concretos (leer, o proponer cambios). Se aplican los mismos permisos que a las notas: `notes:read:*`
para leer, `notes:create` para proponer un archivo nuevo y `notes:update:*` para proponer cambios.
Un agente **nunca escribe**: su propuesta queda pendiente hasta que una persona la aprueba en
Notas → Vaults → Propuestas. No puede mover ni eliminar. Ver [api.md](api.md#vaults).

### Compatibilidad con ZenNotes

ZenNotes y AgentDesk trabajan sobre los mismos archivos. AgentDesk ignora todo lo oculto
(`.zennotes`, `.obsidian`, `.git`), no crea archivos propios, respeta `inbox/`, `quick/`,
`archive/` y `trash/` como carpetas normales y usa `trash/` para eliminar. Si ambos editan a la
vez, AgentDesk se niega a sobrescribir; ZenNotes no tiene por qué hacer lo mismo.

## Notas sincronizadas

### Qué hace y qué no

- Solo participan las notas vinculadas mediante `agentdesk_id` en el frontmatter. El resto del
  vault no se convierte en notas ni se modifica por esta vía.
- Exportar es siempre una decisión de una persona. «Aprobar y exportar» aprueba la versión y la
  escribe en el vault principal; «Descartar y exportar» la descarta y la escribe en el secundario.
  Una nota aprobada no se puede descartar directamente: antes hay que pedir cambios.
- Un cambio hecho en el vault entra como versión nueva **pendiente de revisión**.
- La revisión periódica importa, pero nunca exporta. «Sincronizar» sí envía los cambios de una
  nota que sigue aprobada (o descartada).
- Si cambian los dos lados no se escribe nada hasta elegir en «Resolver conflicto».
- La sincronización no borra archivos. El único borrado es el del origen al mover una nota, tras
  confirmarlo. Si eliminas desde el explorador un archivo vinculado, la nota se desvincula (y se
  conserva). Un archivo dentro de `trash/` ya no cuenta para su nota.
- Los agentes no tienen ruta REST ni herramienta MCP para vincular, exportar o resolver.
- Renombrar un archivo actualiza su ruta, no el título de la nota.
- La primera vez que se vincula un archivo solo se añade `agentdesk_id`. Al escribir una nota se
  actualizan `agentdesk_id`, `agentdesk_version` y el cuerpo; las demás líneas del frontmatter se
  conservan tal cual. Cambiar etiquetas o categoría después no reescribe esas claves.

## Configuración

En `.env`:

| Variable | Por defecto | Qué es |
|---|---|---|
| `COMPOSE_PROFILES` | (vacío) | `obsidian` para que exista el worker |
| `OBSIDIAN_VAULT_HOST_PATH` | `/srv/nvme/vault` | Vault principal en el anfitrión |
| `OBSIDIAN_DISCARDED_VAULT_HOST_PATH` | `/srv/nvme/vault-discarted` | Vault de descartes |
| `OBSIDIAN_UID`, `OBSIDIAN_GID` | `1001` | Usuario del worker (nunca `0`) |

Dentro del contenedor las rutas son `OBSIDIAN_VAULT_PATH` y `OBSIDIAN_DISCARDED_VAULT_PATH`. No
pueden ser la misma ni estar una dentro de la otra.

En **Ajustes → Obsidian**: interruptor, carpetas por defecto, intervalo de revisión y reglas de
destino (carpeta, categoría o etiqueta → carpeta del vault; gana la primera que coincide). Las
reglas solo sugieren: la ruta se confirma al exportar.

## Permisos

El worker necesita leer y escribir en ambos vaults, y nunca se ejecuta como `root`. Si los
archivos son de `root` (modos `664`/`775`), sirve `OBSIDIAN_UID=1001` con `OBSIDIAN_GID=0`, que
escribe por el grupo; lo que cree quedará a nombre de `1001`, así que comprueba que ZenNotes y tu
sincronización Git pueden seguir modificándolo. Para ver el propietario y el grupo actuales:

```bash
stat -c '%u %g %a %n' /srv/nvme/vault /srv/nvme/vault-discarted
```

Pon esos valores en `OBSIDIAN_UID` y `OBSIDIAN_GID`. Los archivos nuevos se crean con modo `664`
y las carpetas con `775`, para que la sincronización Git del vault principal pueda seguir
trabajando con ellos. Los archivos existentes conservan su modo; al reescribirlos pasan a
pertenecer al usuario del worker. En OpenMediaVault revisa también las ACL de la carpeta
compartida.

## Despliegue en ZimaBoard (OpenMediaVault)

1. Haz copia de la base de datos (`./scripts/backup.sh`) y confirma que el vault principal está
   sincronizado en Git.
2. Los dos directorios deben existir: Compose no los crea.
3. Completa las variables en `.env`, incluida `COMPOSE_PROFILES=obsidian`.
4. `docker compose up -d --build`. La app aplica las migraciones antes de que arranque el worker.
5. En Ajustes, comprueba que el worker ve ambos vaults y activa la integración.
6. Prueba primero con una nota de ensayo antes de vincular notas reales.

Sin ese perfil el worker no se crea y nada cambia. No uses `--profile` en la línea de órdenes:
un `docker compose up` posterior sin él dejaría el worker con la versión antigua.

## Recuperación

| Situación | Qué hacer |
|---|---|
| Reinicio a mitad de un trabajo | Nada: se reencola al arrancar. Exportar dos veces no duplica. |
| Trabajo fallido | Corrige la causa y repite la acción. Los errores de disco se reintentan hasta 5 veces. |
| Vault no montado | No se marca nada como desaparecido. Monta y reinicia el worker. |
| Archivo desaparecido | Restáuralo con Git y sincroniza, o expórtalo de nuevo, o desvincula. |
| Identificador duplicado | Quita `agentdesk_id` de la copia que sobra y sincroniza. |
| Archivo movido al otro vault a mano | Desvincula y vuelve a vincular. |
| Marcas de conflicto de Git | Resuélvelas en el vault; no se importan. |
| Restaurar una copia antigua de la base | Desactiva la integración antes, restaura y revisa las rutas: una base atrasada puede ver como cambio externo lo que ella misma exportó, que entrará como pendiente de revisión. |

`backup.sh` incluye estas tablas (también el índice, el historial de los archivos y el texto externo
de los conflictos abiertos), pero **no los vaults**: su copia sigue siendo responsabilidad de tu sincronización.

## Límites conocidos

- Un cambio importado por la revisión periódica no refresca una nota ya abierta: recarga la página.
- Una carpeta ilegible dentro de un vault detiene la revisión de todo ese vault (queda en el
  historial) hasta corregir los permisos.
- Un archivo escrito hace menos de 5 segundos espera a la siguiente revisión.
- Entre la última comprobación del hash y la sustitución del archivo queda una ventana muy breve
  en la que otro proceso podría escribir.
- Solo se editan archivos UTF-8 de hasta 1 MB; los demás aparecen marcados y sin contenido.
- Los archivos cuyo nombre lleva caracteres como `:` o `?`, y todo lo oculto, se ignoran.
- No se mueve entre vaults desde el explorador, ni se cambia solo mayúsculas/minúsculas de un
  nombre, ni se suben adjuntos.
- Con la integración desactivada no se indexa ni se escribe; lo ya indexado sigue visible.
- El explorador carga el árbol completo: está probado con unas 1.000 notas, no con decenas de
  miles.

## Pruebas

```bash
npm test                                              # vaults temporales, sin base de datos
# Con base: incluye un vault ficticio de 1.000 notas (tests/integration/vault-pg.test.ts)
TEST_DATABASE_URL=postgres://… npm test -- --no-file-parallelism   # con una base desechable
```
