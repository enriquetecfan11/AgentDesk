# Despliegue de AgentDesk 0.3.0 en producción

Para el agente encargado de la **ZimaBoard con OpenMediaVault**. Actualiza una instalación 0.2.0
que ya tiene datos. Hazlo en orden; si una comprobación no da lo esperado, **para** y avisa.

Una instalación 0.1.0 tiene cambios incompatibles: lee antes
[docs/actualizacion.md](docs/actualizacion.md) y avisa a la persona.

> **Aviso:** las últimas fases de la 0.3.0 (vaults, rediseño de Notas y de Agentes, «+ Crear» y
> captura rápida) **no se han compilado, probado ni abierto en un navegador**. Esta es su primera
> compilación: por eso la sección 4 va antes de tocar lo que está en marcha.

## 0. Reglas

- **Nunca** ejecutes `docker compose down -v`, `docker volume rm` ni `docker system prune --volumes`:
  la base de datos y los artefactos viven en los volúmenes `agentdesk_pgdata` y `agentdesk_uploads`.
- No cambies `POSTGRES_USER`, `POSTGRES_PASSWORD` ni `POSTGRES_DB`, ni el nombre del proyecto
  Compose (`agentdesk`).
- No ejecutes `git clean`, `git reset --hard` ni `git add -A && git commit` dentro de los vaults.
- No muestres ni copies el contenido de `.env` en informes o registros.
- No corrijas código en esta máquina: si falla la compilación o una prueba, informa con la salida.
- Pide permiso a la persona antes de cambiar propietarios, modos o ACL de los vaults, antes de
  restaurar una copia y antes de activar la integración sobre los vaults reales.

## 1. Qué cambia

- Barra de navegación superior, Notas y Agentes rediseñados, botón «+ Crear» y captura rápida nueva.
- Explorador de los dos vaults, con gestión de archivos, y acceso de agentes por REST y MCP
  (leen lo compartido y **proponen** cambios que aprueba una persona).
- Migraciones `0012_note_favorites` y `0013_vault_index`: solo añaden tablas.
- No hay cambios incompatibles: tokens, notas y configuración siguen igual.

Detalle: [CHANGELOG.md](CHANGELOG.md) y [docs/REDESIGN-0.3.0.md](docs/REDESIGN-0.3.0.md).

## 2. Comprobaciones previas

Todos los comandos se ejecutan desde la carpeta de la instalación:

```bash
cd /ruta/a/agentdesk          # la carpeta que tiene docker-compose.yml y .env
git status --porcelain                      # vacío: sin cambios locales
git rev-parse HEAD | tee ~/agentdesk-commit-anterior.txt
grep '"version"' package.json               # anótala: se espera 0.2.0
docker compose version
docker compose ps                           # db y app en marcha y healthy
curl -fsS "http://127.0.0.1:${APP_PORT:-3000}/api/health"
df -h . /var/lib/docker                     # espacio para la imagen y la copia
```

Si la instalación se gestiona con el plugin Compose de OMV en lugar de con un clon Git, para aquí:
esta guía supone un clon.

Anota el estado de los datos, para compararlo después:

```bash
set -a; . ./.env; set +a
q() { docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c "$1"; }
estado() {
  q "select 'migraciones', count(*) from drizzle.__drizzle_migrations"
  q "select 'notas', count(*), md5(coalesce(string_agg(id||title||content_md, ',' order by id), '')) from notes"
  q "select 'tareas', count(*) from tasks"
  q "select 'proyectos', count(*) from projects"
  q "select 'agentes', count(*) from agents"
  q "select 'tokens_sin_revocar', count(*) from api_tokens where revoked_at is null"
}
estado | tee ~/agentdesk-antes.txt          # desde 0.2.0: migraciones|12
```

Con un número de migraciones entre 13 y 14 la máquina ya tenía una 0.3.0 intermedia: se puede
seguir, anótalo en el informe.

## 3. Copias de seguridad

```bash
./scripts/backup.sh                                   # base de datos y artefactos
ls -lh backups/ | tail -1
tar -tzf "$(ls -t backups/*.tar.gz | head -1)"        # meta.txt, db.sql, uploads.tar
cp -p .env ~/agentdesk.env.antes-de-0.3.0 && chmod 600 ~/agentdesk.env.antes-de-0.3.0
docker tag agentdesk:latest agentdesk:anterior        # para volver sin reconstruir
```

Los vaults **no** van en esa copia. Guárdalos aparte, en un disco con espacio, y confirma que el
principal está al día en Git:

```bash
sudo tar --acls --xattrs -czf /ruta/copias/vaults-antes-de-0.3.0.tar.gz \
  -C /srv/nvme vault vault-discarted
git -C /srv/nvme/vault status --porcelain             # idealmente vacío
git -C /srv/nvme/vault rev-parse HEAD | tee ~/vault-commit-anterior.txt
```

Copia `backups/`, el `.env` guardado y el archivo de los vaults a otra máquina.

## 4. Traer el código, probar y compilar

Nada de esta sección afecta a la versión en marcha.

```bash
git pull --ff-only
grep '"version"' package.json                # 0.3.0

# Tipos y pruebas en un contenedor desechable, sin .env ni base de datos
git archive HEAD | docker run --rm -i node:22-bookworm-slim sh -c \
  'mkdir /tmp/app && cd /tmp/app && tar -x && npm ci && npm run typecheck && npm test'

docker compose config --quiet && echo ok
docker compose build                         # la versión anterior sigue atendiendo
```

Las pruebas de integración con PostgreSQL se saltan: necesitan una base desechable. **No** les des
la de producción.

Si fallan los tipos, las pruebas o el build, **para**: no ejecutes la sección 5. Devuelve el código
a como estaba con `git checkout "$(cat ~/agentdesk-commit-anterior.txt)"` e informa con la salida
del error.

La imagen se construye en la propia máquina. Con poca memoria puede tardar mucho o fallar.

## 5. Actualizar

```bash
docker compose up -d                         # aquí hay un corte breve
```

Como alternativa a `docker compose build` y `up`, `./despliegue.sh` borra los contenedores de la
aplicación y la imagen `agentdesk:latest` y los crea de nuevo (no toca la base de datos, los
volúmenes ni el código). Hay corte mientras compila, y si la compilación falla la aplicación queda
parada: no sustituye a las comprobaciones de la sección 4 ni a las copias de la sección 3.

Las migraciones las aplica el arranque de `app` (`docker/entrypoint.sh`). No hay que lanzarlas a
mano.

```bash
docker compose ps                            # db y app healthy (y el worker, si estaba activo)
docker compose logs --tail 50 app            # sin errores de migración
./scripts/verify.sh
estado | tee ~/agentdesk-despues.txt
diff ~/agentdesk-antes.txt ~/agentdesk-despues.txt   # solo cambia migraciones: 12 -> 14
```

Los recuentos pueden diferir si alguien escribió entre las dos mediciones; compruébalo antes de
seguir. `scripts/smoke.sh` **no** es para producción: crea datos de prueba.

## 6. Recorrido por la interfaz

Es la primera vez que se abre: repásalo en escritorio y móvil, en tema claro y oscuro. Anota lo que
falle o se vea mal; si no puedes usar un navegador, pide este recorrido a la persona.

| Zona | Comprobar |
|---|---|
| Sesión | Iniciar sesión; todas las secciones de la barra superior y del menú móvil abren |
| Notas | Abrir, editar y guardar una nota de ensayo; favoritas, filtros, pestañas y panel derecho |
| Agentes | Listado por ecosistemas, búsqueda y filtros; las cinco pestañas de una ficha |
| Agente de ensayo | Crearlo, autorizar acceso, emitir un token, delegarle algo, revocar y eliminar |
| «+ Crear» | Captura rápida, tarea, nota, proyecto y agente |
| Captura | Tecla `C`, escribir «probar mañana 10:00 p1», Intro: la tarea se crea con esos datos |
| Paleta | `Ctrl/⌘ K`, buscar una tarea, «Nueva tarea» |

Borra al terminar lo que hayas creado para probar.

## 7. Vaults y worker de Obsidian

El explorador de vaults necesita el worker y la integración activada en Ajustes → Obsidian. La
0.3.0 permite además crear, renombrar, mover y eliminar archivos desde la interfaz, así que revisa
los permisos aunque el worker ya estuviera activo.

Dentro del contenedor, el worker es el usuario `OBSIDIAN_UID:OBSIDIAN_GID` (nunca `0`), sin más
grupos. Elige el usuario que hace la sincronización Git del vault principal; necesita `rwx` en
**todas** las carpetas de ambos vaults.

```bash
stat -c '%u %g %a %n' /srv/nvme/vault /srv/nvme/vault-discarted
getfacl -p /srv/nvme/vault /srv/nvme/vault-discarted
# No debe salir ninguna carpeta:
sudo -u "#<UID>" -g "#<GID>" find /srv/nvme/vault /srv/nvme/vault-discarted \
  -path '*/.git' -prune -o -type d \( ! -readable -o ! -writable -o ! -executable \) -print
```

En OMV las ACL se gestionan desde la carpeta compartida: cambia ahí lo que falte, no con
`chmod -R` ni `setfacl -R`, y solo con permiso.

Si el worker **no** estaba activo, añade a `.env` y arráncalo (ver
[docs/obsidian.md](docs/obsidian.md)):

```dotenv
COMPOSE_PROFILES=obsidian
OBSIDIAN_VAULT_HOST_PATH=/srv/nvme/vault
OBSIDIAN_DISCARDED_VAULT_HOST_PATH=/srv/nvme/vault-discarted
OBSIDIAN_UID=<UID>
OBSIDIAN_GID=<GID>
```

```bash
docker compose run --rm --no-deps --entrypoint sh obsidian-worker -c \
  'id; for v in /vaults/main /vaults/discarded; do test -r $v -a -w $v -a -x $v && echo "$v ok" || echo "$v SIN PERMISO"; done'
docker compose up -d
docker compose logs --tail 30 obsidian-worker         # sin reinicios ni errores
```

### Validación

1. Ajustes → Obsidian indica que el worker está en marcha y los dos vaults disponibles.
2. Con permiso de la persona, activa la integración. El indexado inicial no modifica archivos:
   `git -C /srv/nvme/vault status --porcelain` debe seguir igual.
3. En Notas → Vaults aparecen los dos árboles. Crea un archivo de ensayo, edítalo, renómbralo y
   elimínalo (va a `trash/`); comprueba propietario y modo con `ls -l`.
4. Comprueba que la sincronización Git del vault principal sigue funcionando.

AgentDesk no ejecuta Git ni toca `.git` ni `.obsidian`.

## 8. Rollback

Las migraciones de esta versión solo añaden tablas, así que basta con volver a la imagen y al código
anteriores, sin restaurar la base:

```bash
git checkout "$(cat ~/agentdesk-commit-anterior.txt)"
docker tag agentdesk:anterior agentdesk:latest
docker compose up -d --no-build
./scripts/verify.sh
```

Si aun así los datos quedan mal, restaurar **descarta todo lo escrito después de la copia**: pide
confirmación antes.

```bash
./scripts/restore.sh backups/agentdesk-AAAA-MM-DD-HHMM.tar.gz
```

`git checkout` de un commit deja el repositorio sin rama; para volver a actualizar,
`git checkout main`. Los vaults no se tocan al restaurar: revisa `git -C /srv/nvme/vault status` y
decide con la persona qué hacer con los cambios. No restaures encima el `.tar.gz` de los vaults sin
revisarlo.

## 9. Qué no está probado

La compilación y la interfaz de las últimas fases de la 0.3.0, los comandos de la sección 4, este
rollback, y en la ZimaBoard los permisos y ACL reales, los vaults reales y su volumen de notas.

## 10. Informe final

Comunica: commit desplegado, resultado de tipos, pruebas y build, `docker compose ps`, comparación
de recuentos, ruta de las copias, fallos del recorrido de la sección 6, si el worker quedó activo y
cualquier paso omitido.
