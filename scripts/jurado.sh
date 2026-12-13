#!/usr/bin/env bash
# Levanta LitiGO para el jurado en este equipo y lo publica con un túnel HTTPS de Cloudflare.
# Uso (desde la raíz del repo):  ./scripts/jurado.sh
# Detener: Ctrl+C (cierra el túnel, el front y el backend).
# Guía completa: docs/DEMO-JURADO.md
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
BACK="$RAIZ/backend"
WEB="$RAIZ/web"
LOGS="$RAIZ/.jurado-logs"
mkdir -p "$LOGS"

falta() { echo "✗ $1"; exit 1; }
command -v node >/dev/null || falta "Falta Node.js 20 o superior: https://nodejs.org"
command -v cloudflared >/dev/null || falta "Falta cloudflared. En Mac: brew install cloudflared · Otros: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
[ -f "$BACK/.env" ] || falta "Falta backend/.env. Cópialo de backend/.env.example y pon CROMA_API_KEY (pídela por un canal privado, nunca por git)."
grep -q '^CROMA_API_KEY=croma_' "$BACK/.env" || echo "⚠ backend/.env no tiene CROMA_API_KEY: los procesos de lo contencioso (SAMAI) no se podrán consultar."

# Claves de los avisos del navegador: se generan una sola vez en este equipo, si faltan.
if ! grep -q '^VAPID_PRIVATE_KEY=.\+' "$BACK/.env"; then
  echo "→ Generando claves VAPID para los avisos del navegador…"
  (cd "$BACK" && npx --yes web-push generate-vapid-keys --json) | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const k = JSON.parse(s);
      console.log(`\nVAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}\nVAPID_SUBJECT=mailto:avisos@example.com`);
    });' >> "$BACK/.env"
fi

# Base propia del jurado: copia de la demo limpia. No toca data/app.db.
if [ ! -f "$BACK/data/jurado.db" ]; then
  cp "$BACK/data/demo-jurado.db" "$BACK/data/jurado.db"
  echo "→ Base del jurado creada desde data/demo-jurado.db"
fi

echo "→ Instalando dependencias…"
(cd "$BACK" && npm ci --silent)
(cd "$WEB" && npm ci --silent)

echo "→ Compilando el front (modo producción)…"
(cd "$WEB" && NEXT_PUBLIC_API_URL="" NEXT_PUBLIC_DEMO_JURADO=1 npm run build > "$LOGS/build.log" 2>&1) || falta "Falló la compilación del front: revisa $LOGS/build.log"

PIDS=()
limpiar() { echo; echo "→ Cerrando…"; for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap limpiar EXIT INT TERM

echo "→ Backend en localhost:3001 (modo jurado, consultas en vivo)…"
(cd "$BACK" && DEMO_JURADO=1 MODO_DATOS=vivo DB_PATH=./data/jurado.db API_HOST=localhost PORT=3001 npm start > "$LOGS/backend.log" 2>&1) &
PIDS+=($!)

echo "→ Front en localhost:3000…"
(cd "$WEB" && NEXT_PUBLIC_API_URL="" NEXT_PUBLIC_DEMO_JURADO=1 npm start -- -p 3000 > "$LOGS/web.log" 2>&1) &
PIDS+=($!)

for i in $(seq 1 60); do curl -s localhost:3000/api/salud >/dev/null 2>&1 && break; sleep 1; done
curl -s localhost:3000/api/salud >/dev/null 2>&1 || falta "El front o el backend no arrancaron: revisa $LOGS/"

# En Mac, que el equipo no se duerma mientras el túnel esté abierto.
if command -v caffeinate >/dev/null; then caffeinate -dims & PIDS+=($!); fi

echo "→ Abriendo el túnel HTTPS… (la URL pública aparece abajo: https://…trycloudflare.com)"
cloudflared tunnel --no-autoupdate --url http://localhost:3000 2>&1 | tee "$LOGS/tunel.log" | grep --line-buffered -o 'https://[a-z0-9-]*\.trycloudflare\.com' | while read -r url; do
  echo
  echo "════════════════════════════════════════════════════════════"
  echo "  LitiGO para el jurado:  $url"
  echo "  Cada juez entra con su propio correo."
  echo "════════════════════════════════════════════════════════════"
done
