# Radicado Al Día

Prototipo para el reto **"Mis procesos al día"** (GovTech Hackathon 2026, track Justicia).

| Carpeta | Qué hay |
|---|---|
| `web/` | Front en Next.js |
| `backend/` | Servicio que consulta las fuentes |
| `docs/` | Contrato de datos entre el front y el backend |

## Correr el proyecto

El front necesita el backend encendido. Con la configuración de ejemplo usa datos de prueba, sin internet ni claves.

```bash
# Terminal 1
cd backend
npm install
cp .env.example .env
npm run dev   # http://localhost:3001

# Terminal 2
cd web
npm install
npm run dev   # http://localhost:3000
```

Para entrar con los datos de prueba: `abogada.demo@ejemplo.co`.

## Cómo trabajamos

- `main` siempre debe correr. Cada uno trabaja en su rama (`front/...`, `back/...`) y abre un pull request.
- Si cambia el contrato de datos, se actualiza `web/src/lib/data.ts` y `docs/README-backend.md` en el mismo PR.
