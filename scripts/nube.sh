#!/usr/bin/env bash
# Arranque de LitiGO en la nube (Dockerfile de la raíz). Hace lo mismo que scripts/jurado.sh, sin túnel:
# el backend escucha solo dentro del contenedor (127.0.0.1:3001) y lo único público es el front, que le pasa /api.
# Guía: docs/DESPLIEGUE.md
set -euo pipefail

APP="$(cd "$(dirname "$0")/.." && pwd)"
PUERTO="${PORT:-3000}"

# Base del jurado: si no existe (primer arranque, o un disco nuevo), se copia la demo limpia.
export DB_PATH="${DB_PATH:-$APP/backend/data/jurado.db}"
mkdir -p "$(dirname "$DB_PATH")"
if [ ! -f "$DB_PATH" ]; then
  cp "$APP/backend/data/demo-jurado.db" "$DB_PATH"
  echo "→ Base creada desde backend/data/demo-jurado.db en $DB_PATH"
fi

# Dirección pública: la da Render (RENDER_EXTERNAL_URL). Sirve para los regresos de Google y Microsoft
# y para los enlaces del resumen por correo. Se puede fijar a mano con OAUTH_URL_BASE.
export OAUTH_URL_BASE="${OAUTH_URL_BASE:-${RENDER_EXTERNAL_URL:-http://localhost:$PUERTO}}"
export FRONTEND_ORIGIN="${FRONTEND_ORIGIN:-$OAUTH_URL_BASE}"

echo "→ Backend en 127.0.0.1:3001 (DEMO_JURADO=${DEMO_JURADO:-0}, MODO_DATOS=${MODO_DATOS:-fixtures})"
(cd "$APP/backend" && API_HOST=127.0.0.1 PORT=3001 exec node --import tsx src/index.ts) &
BACK=$!

echo "→ Front en 0.0.0.0:$PUERTO · pública: $OAUTH_URL_BASE"
(cd "$APP/web" && exec node_modules/.bin/next start -p "$PUERTO" -H 0.0.0.0) &
WEB=$!

# Si cualquiera de los dos se cae, se cierra el otro y el contenedor termina: la plataforma lo reinicia.
parar() { kill "$BACK" "$WEB" 2>/dev/null || true; }
trap 'parar; exit 0' TERM INT
# Sin "wait -n" para que también corra con la bash 3.2 de macOS.
while kill -0 "$BACK" 2>/dev/null && kill -0 "$WEB" 2>/dev/null; do sleep 2 & wait $!; done
echo "✗ El backend o el front se detuvo: se cierra el contenedor."
parar
wait || true
exit 1
