# Integración con Obsidian

Sincroniza en ambos sentidos las notas **vinculadas**. Está desactivada por defecto.

## Qué hace y qué no

- Solo participan las notas vinculadas mediante `agentdesk_id` en el frontmatter. El resto del
  vault se lee para detectar identificadores, pero no se importa ni se modifica.
- Exportar es siempre una decisión de una persona. «Aprobar y exportar» aprueba la versión y la
  escribe en el vault principal; «Descartar y exportar» la descarta y la escribe en el secundario.
  Una nota aprobada no se puede descartar directamente: antes hay que pedir cambios.
- Un cambio hecho en el vault entra como versión nueva **pendiente de revisión**.
- La revisión periódica importa, pero nunca exporta. «Sincronizar» sí envía los cambios de una
  nota que sigue aprobada (o descartada).
- Si cambian los dos lados no se escribe nada hasta elegir en «Resolver conflicto».
- No borra archivos. El único borrado es el del origen al mover una nota, tras confirmarlo.
- No ejecuta Git ni toca `.git`, `.obsidian`, archivos ocultos ni nada que no sea `.md`.
- Los agentes no tienen ruta REST ni herramienta MCP para nada de esto.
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

El worker necesita leer y escribir en ambos vaults. Usa el propietario y grupo que ya tengan:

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

`backup.sh` incluye estas tablas (también el texto externo de los conflictos abiertos), pero **no
los vaults**: su copia sigue siendo responsabilidad de tu sincronización.

## Límites conocidos

- Un cambio importado por la revisión periódica no refresca una nota ya abierta: recarga la página.
- Una carpeta ilegible dentro de un vault detiene la revisión de todo ese vault (queda en el
  historial) hasta corregir los permisos.
- Un archivo escrito hace menos de 5 segundos espera a la siguiente revisión.
- Entre la última comprobación del hash y la sustitución del archivo queda una ventana muy breve
  en la que otro proceso podría escribir.
- Solo se admiten archivos UTF-8 de hasta 1 MB.
- Los archivos cuyo nombre lleva caracteres como `:` o `?` se ignoran.

## Pruebas

```bash
npm test                                              # vaults temporales, sin base de datos
TEST_DATABASE_URL=postgres://… npm test -- --no-file-parallelism   # con una base desechable
```
