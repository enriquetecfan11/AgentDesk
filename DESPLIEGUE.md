# Despliegue de AgentDesk 0.2.0 en producción

> **De 0.2.0 a 0.3.0:** no hay cambios incompatibles. Haz copia (`./scripts/backup.sh`), etiqueta la
> imagen actual y ejecuta `docker compose up -d --build`; las migraciones `0012` y `0013` solo añaden
> tablas. El explorador de vaults necesita el worker (secciones 6 y 7) y la integración activada en
> Ajustes; al activarla indexa los dos vaults **sin modificar ningún archivo**. Antes, confirma que
> el vault principal está al día en Git y revisa los permisos de escritura
> ([docs/obsidian.md](docs/obsidian.md#permisos)). El resto de esta guía es el paso de 0.1.0 a 0.2.0.

Para el agente encargado de la **ZimaBoard con OpenMediaVault**. Actualiza una instalación 0.1.0
que ya tiene datos. Hazlo en orden; si una comprobación no da lo esperado, **para** y avisa.

## 0. Reglas

- **Nunca** ejecutes `docker compose down -v`, `docker volume rm` ni `docker system prune --volumes`:
  la base de datos y los artefactos viven en los volúmenes `agentdesk_pgdata` y `agentdesk_uploads`.
- No cambies `POSTGRES_USER`, `POSTGRES_PASSWORD` ni `POSTGRES_DB`, ni el nombre del proyecto
  Compose (`agentdesk`).
- No ejecutes `git clean`, `git reset --hard` ni `git add -A && git commit` dentro de los vaults.
- No muestres ni copies el contenido de `.env` en informes o registros.
- Pide permiso a la persona antes de cambiar propietarios, modos o ACL de los vaults, antes de
  restaurar una copia y antes de activar la integración sobre los vaults reales.

## 1. Requisitos

| Requisito | Cómo comprobarlo |
|---|---|
| Docker y Docker Compose v2 | `docker version && docker compose version` |
| Git y acceso al repositorio | `git fetch` en la carpeta de la instalación |
| Espacio para la imagen nueva y la copia | `df -h . /var/lib/docker` |
| Vaults presentes | `test -d /srv/nvme/vault && test -d /srv/nvme/vault-discarted && echo ok` |

La imagen se construye en la propia máquina. Con poca memoria el build puede tardar mucho o
fallar; si falla, la versión en marcha sigue funcionando.

Todos los comandos se ejecutan desde la carpeta de la instalación:

```bash
cd /ruta/a/agentdesk          # la carpeta que tiene docker-compose.yml y .env
```

Si la instalación se gestiona con el plugin Compose de OMV en lugar de con un clon Git, para aquí:
esta guía supone un clon.

## 2. Comprobaciones previas

```bash
git status --porcelain                      # vacío: sin cambios locales
git rev-parse HEAD | tee ~/agentdesk-commit-anterior.txt
grep version package.json                   # "0.1.0"
docker compose ps                           # db y app en marcha y healthy
curl -fsS "http://127.0.0.1:${APP_PORT:-3000}/api/health"
docker volume ls | grep agentdesk_          # pgdata y uploads
```

Anota el estado de los datos, para compararlo después:

```bash
set -a; . ./.env; set +a
q() { docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "$1"; }
{
  q "select 'migraciones', count(*) from drizzle.__drizzle_migrations"
  q "select 'notas', count(*), md5(coalesce(string_agg(id||title||content_md, ',' order by id), '')) from notes"
  q "select 'tareas', count(*) from tasks"
  q "select 'proyectos', count(*) from projects"
} | tee ~/agentdesk-antes.txt             # migraciones|6
```

Vault principal (con el usuario que hace la sincronización Git):

```bash
git -C /srv/nvme/vault status --porcelain   # idealmente vacío
git -C /srv/nvme/vault rev-parse HEAD | tee ~/vault-commit-anterior.txt
```

## 3. Avisar de los cambios incompatibles

Confírmalo con la persona **antes** de actualizar:

- Los tokens de agentes distintos de Mara, Arvis, Atlas, Pixel y Max dejan de funcionar.
- Los tokens de esos cinco no ganan `notes:submit` ni `notes:history`: habrá que emitir nuevos.
- Pixel pasa a leer solo las notas compartidas con él.
- Las notas existentes quedan como borradores privados sin aprobar.

Detalle: [docs/actualizacion.md](docs/actualizacion.md) y [CHANGELOG.md](CHANGELOG.md).

## 4. Copias de seguridad

```bash
./scripts/backup.sh                                   # base de datos y artefactos
ls -lh backups/ | tail -1
tar -tzf "$(ls -t backups/*.tar.gz | head -1)"        # meta.txt, db.sql, uploads.tar
cp -p .env ~/agentdesk.env.antes-de-0.2.0 && chmod 600 ~/agentdesk.env.antes-de-0.2.0
docker tag agentdesk:latest agentdesk:0.1.0           # para volver sin reconstruir
```

Los vaults **no** van en esa copia. Guárdalos aparte, en un disco con espacio:

```bash
sudo tar --acls --xattrs -czf /ruta/copias/vaults-antes-de-0.2.0.tar.gz \
  -C /srv/nvme vault vault-discarted
```

Copia `backups/`, el `.env` guardado y el archivo de los vaults a otra máquina.

## 5. Actualizar la aplicación (sin Obsidian)

Comprueba que `.env` **no** define todavía `COMPOSE_PROFILES=obsidian`.

```bash
git pull --ff-only
grep '"version"' package.json                # 0.2.0
docker compose config --quiet && echo ok
docker compose build                         # la 0.1.0 sigue atendiendo mientras tanto
docker compose up -d                         # aquí hay un corte breve
```

Las migraciones `0006`–`0011` las aplica el arranque de `app`
(`docker/entrypoint.sh`). No hay que lanzarlas a mano. No tienen marcha atrás.

### Validación

```bash
docker compose ps                            # db y app healthy
docker compose logs --tail 50 app            # sin errores de migración
curl -fsS "http://127.0.0.1:${APP_PORT:-3000}/api/health"
./scripts/verify.sh
{
  q "select 'migraciones', count(*) from drizzle.__drizzle_migrations"
  q "select 'notas', count(*), md5(coalesce(string_agg(id||title||content_md, ',' order by id), '')) from notes"
  q "select 'tareas', count(*) from tasks"
  q "select 'proyectos', count(*) from projects"
} | tee ~/agentdesk-despues.txt
diff ~/agentdesk-antes.txt ~/agentdesk-despues.txt   # solo cambia migraciones: 6 -> 12
```

Los recuentos pueden diferir si alguien escribió entre las dos mediciones; compruébalo antes de
seguir. En la interfaz: inicia sesión, abre Notas, Tareas y Agentes, y emite los tokens nuevos que
correspondan.

`scripts/smoke.sh` **no** es para producción: crea datos de prueba.

## 6. Permisos de los vaults

Dentro del contenedor, el worker es el usuario `OBSIDIAN_UID:OBSIDIAN_GID` (nunca `0`), sin más
grupos.

```bash
stat -c '%u %g %a %n' /srv/nvme/vault /srv/nvme/vault-discarted
getfacl -p /srv/nvme/vault /srv/nvme/vault-discarted
id <usuario-que-sincroniza-git>
```

- Elige el UID y GID del usuario que hace la sincronización Git del vault principal. Así los
  archivos que escriba el worker siguen siendo suyos.
- Ese usuario o grupo necesita lectura, escritura y entrada (`rwx`) en **todas** las carpetas de
  ambos vaults. Una sola carpeta ilegible detiene la revisión de su vault.
- El worker crea archivos `664` y carpetas `775`. Con ACL, el grupo efectivo lo limita la máscara.
- En OMV las ACL se gestionan desde la carpeta compartida: cambia ahí lo que falte, no con
  `chmod -R` ni `setfacl -R` a ciegas, y solo con permiso de la persona.

Carpetas que ese usuario no puede usar (no debe salir ninguna):

```bash
sudo -u "#<UID>" -g "#<GID>" find /srv/nvme/vault /srv/nvme/vault-discarted \
  -path '*/.git' -prune -o -type d \( ! -readable -o ! -writable -o ! -executable \) -print
```

## 7. Activar el worker de sincronización

Añade a `.env` (ver [docs/obsidian.md](docs/obsidian.md)):

```dotenv
COMPOSE_PROFILES=obsidian
OBSIDIAN_VAULT_HOST_PATH=/srv/nvme/vault
OBSIDIAN_DISCARDED_VAULT_HOST_PATH=/srv/nvme/vault-discarted
OBSIDIAN_UID=<UID>
OBSIDIAN_GID=<GID>
```

Usa la variable, no `--profile`: con `--profile`, una actualización posterior dejaría el worker
ejecutando código antiguo.

Antes de arrancarlo, comprueba el montaje y los permisos sin escribir nada:

```bash
docker compose config | grep -A3 'source: /srv'
docker compose run --rm --no-deps --entrypoint sh obsidian-worker -c \
  'id; for v in /vaults/main /vaults/discarded; do test -r $v -a -w $v -a -x $v && echo "$v ok" || echo "$v SIN PERMISO"; done'
docker compose up -d
docker compose ps                            # obsidian-worker en marcha, sin reinicios
docker compose logs --tail 30 obsidian-worker
```

La integración sigue **desactivada** hasta que la persona la encienda en Ajustes → Obsidian.

### Validación

1. Ajustes → Obsidian indica que el worker está en marcha y los dos vaults disponibles.
2. Activa la integración. La revisión inicial no modifica ningún archivo:
   `git -C /srv/nvme/vault status --porcelain` debe seguir igual.
3. Con una nota de ensayo: «Aprobar y exportar», comprueba el archivo y su propietario
   (`ls -l`), edítalo, pulsa «Sincronizar» y verifica que entra como versión pendiente de revisión.
4. Comprueba que la sincronización Git del vault principal sigue funcionando con ese archivo.
5. `git -C /srv/nvme/vault status --porcelain` solo muestra la nota de ensayo.

AgentDesk no ejecuta Git ni toca `.git`, `.obsidian` ni notas sin vincular.

## 8. Rollback

Restaurar descarta lo escrito después de la copia. Pide confirmación.

Si falló el build, no hay nada que deshacer. Si la 0.2.0 ya arrancó, la base está migrada y hay
que restaurarla:

```bash
# 1. Desactiva la integración en Ajustes y quita el worker (la 0.1.0 no lo conoce).
docker compose rm -sf obsidian-worker
#    Quita COMPOSE_PROFILES=obsidian de .env.

# 2. Código e imagen anteriores.
git checkout "$(cat ~/agentdesk-commit-anterior.txt)"
docker tag agentdesk:0.1.0 agentdesk:latest
docker compose up -d --no-build

# 3. Base de datos y artefactos (la copia anterior a la actualización).
./scripts/restore.sh backups/agentdesk-AAAA-MM-DD-HHMM.tar.gz

# 4. Comprobar.
./scripts/verify.sh
q "select count(*) from drizzle.__drizzle_migrations"      # 6
```

`git checkout` de un commit deja el repositorio sin rama; para volver a actualizar, `git checkout main`.

Los vaults no se tocan al restaurar: los archivos ya exportados siguen ahí. Revisa
`git -C /srv/nvme/vault status` y decide con la persona qué hacer con ellos. No restaures el
archivo `.tar.gz` de los vaults encima sin revisarlo: desharía cambios posteriores.

## 9. Qué está probado y qué no

Probado en Docker Desktop (arm64) con datos ficticios: instalación limpia, actualización desde
0.1.0, copia, restauración y vuelta atrás, sincronización con dos vaults de prueba y Git, y la
imagen amd64 construida y arrancada bajo emulación.

**No probado:** la ZimaBoard, OpenMediaVault y sus ACL, los permisos reales de montaje, los vaults
reales ni su volumen de notas. Tampoco los comandos de las secciones 4 (`tar` de los vaults) y 6
en esa máquina. Trátalos como la primera ejecución.

## 10. Informe final

Al terminar, comunica: commit desplegado, resultado de `docker compose ps`, comparación de
recuentos, ruta de las copias, si el worker quedó activo y cualquier paso omitido.
