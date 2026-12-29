#!/usr/bin/env bash
#
# Vuelve a desplegar AgentDesk desde el código que haya en esta carpeta:
# borra los contenedores de la aplicación y su imagen, la construye y arranca.
# No descarga cambios (hazlo antes) y no toca la base de datos ni los volúmenes.
#
# Si la compilación falla, la aplicación queda parada hasta que se arregle.
#
#   ./despliegue.sh
#
set -euo pipefail

cd "$(dirname "$0")"

IMAGE=agentdesk:latest

# Todo lo que puede fallar sin construir se comprueba antes de borrar nada.
if [ ! -f .env ]; then
  echo "Falta .env. Copia .env.example y edítalo: cp .env.example .env" >&2
  exit 1
fi
docker info >/dev/null
docker compose config --quiet

echo "→ Borrando los contenedores de la aplicación"
# El worker de Obsidian usa la misma imagen: con su perfil se incluye si existe.
docker compose --profile obsidian rm --stop --force app obsidian-worker

if docker image inspect "${IMAGE}" >/dev/null 2>&1; then
  echo "→ Borrando la imagen ${IMAGE}"
  docker image rm "${IMAGE}"
fi

echo "→ Construyendo la imagen"
docker compose build app

echo "→ Arrancando los servicios"
# El worker solo arranca si .env tiene COMPOSE_PROFILES=obsidian.
docker compose up -d --wait

docker compose ps
echo "✓ AgentDesk desplegado"
