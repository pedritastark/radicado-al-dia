# LitiGO en un solo contenedor (guía: docs/DESPLIEGUE.md).
# Lo único público es el front (Next.js); el backend escucha solo dentro del contenedor y el front le pasa /api,
# igual que con scripts/jurado.sh. Sin licencias: Node, Fastify, SQLite y Next.js.

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencias. better-sqlite3 trae binario para Linux; las herramientas de compilación son por si no lo hay.
FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY backend/package.json backend/package-lock.json backend/
COPY web/package.json web/package-lock.json web/
RUN cd backend && npm ci --no-audit --no-fund && cd ../web && npm ci --no-audit --no-fund

# Compilación del front: /api en el mismo dominio y modo jurado.
FROM deps AS build
COPY web web
ENV NEXT_PUBLIC_API_URL="" NEXT_PUBLIC_DEMO_JURADO=1
RUN cd web && npm run build

FROM base
# Valores del modo jurado. Las claves (CROMA_API_KEY, ANTHROPIC_API_KEY, Google, Microsoft, SMTP, VAPID)
# se ponen en la plataforma, nunca en la imagen ni en git.
ENV DEMO_JURADO=1 MODO_DATOS=vivo CPNU_DIRECTA=true
COPY --from=deps /app/backend/node_modules backend/node_modules
COPY backend backend
COPY --from=build /app/web web
COPY scripts/nube.sh scripts/nube.sh
EXPOSE 3000
CMD ["bash", "scripts/nube.sh"]
