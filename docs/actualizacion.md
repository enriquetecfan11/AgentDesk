# Actualizar de 0.1.0 a 0.2.0

Las migraciones `0006`–`0011` se aplican solas al arrancar la app y **no tienen marcha atrás**:
para volver a 0.1.0 hay que restaurar la copia previa.

## Antes: qué va a cambiar

| Qué | Efecto |
|---|---|
| Agentes distintos de Mara, Arvis, Atlas, Pixel y Max | Pierden el acceso directo: sus tokens responden 401 |
| Agentes que ya se llamen como uno del registro | Se reutilizan (sin distinguir mayúsculas), no se duplican |
| Tokens con permisos de notas | Se ajustan a los nuevos permisos, sin ampliarlos. No incluyen `notes:submit` ni `notes:history` |
| Pixel | Solo lee notas compartidas con él: deja de ver incluso las que escribió |
| Notas | Contenido y autoría intactos; quedan como borradores privados sin aprobar |
| Obsidian | Desactivado; sin el perfil `obsidian` el worker ni se crea |

Si usas tokens de otros agentes (un runner en cron, n8n…), planifica activarles el acceso.

## Procedimiento

```bash
cd /ruta/a/agentdesk

# 1. Copia de seguridad. Guarda también el .env, que no va dentro.
./scripts/backup.sh
cp .env .env.antes-de-0.2.0

# 2. Código nuevo
git pull

# 3. Construir y arrancar. Las migraciones se aplican solas.
docker compose up -d --build

# 4. Comprobar
docker compose ps                 # app y db "healthy"
docker compose logs app | grep migrate
./scripts/verify.sh
```

Después, en la interfaz:

1. **Agentes**: revisa quién tiene acceso directo y sus permisos.
2. Emite **tokens nuevos** a los agentes que deban enviar a revisión o leer el historial, y revoca
   los antiguos.
3. Revisa las notas antes de aprobarlas.
4. Si vas a usar Obsidian, sigue [obsidian.md](obsidian.md).

## Volver a 0.1.0

Restaurar descarta todo lo escrito después de la copia. Desactiva antes la integración con
Obsidian y detén el worker: los archivos ya exportados siguen en los vaults.

```bash
docker compose stop obsidian-worker      # si lo usabas
git checkout 8895b84                     # último commit de la 0.1.0
docker compose build
./scripts/restore.sh backups/agentdesk-AAAA-MM-DD-HHMM.tar.gz
```

`restore.sh` recrea la base de datos, así que no quedan restos del esquema 0.2.0.

## Qué se ha probado

En local (Docker Desktop, arm64) con datos ficticios: instalación 0.1.0 con datos, copia,
actualización, comprobación de contenido y tokens, y restauración de vuelta a 0.1.0. No se ha
probado en la ZimaBoard ni con datos reales.
