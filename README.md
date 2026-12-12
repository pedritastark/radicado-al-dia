# Radicado Al Día

Prototipo para el reto **"Mis procesos al día"** (GovTech Hackathon 2026, track Justicia).

| Carpeta | Qué hay |
|---|---|
| `web/` | Front en Next.js (datos simulados en `web/src/lib/data.ts`) |
| `backend/` | Servicio que consulta las fuentes |
| `docs/` | Guía para el backend y acuerdos de integración |

## Correr el front

```bash
cd web
npm install
npm run dev   # http://localhost:3000
```

## Cómo trabajamos

- `main` siempre debe correr. Cada uno trabaja en su rama (`front/...`, `back/...`) y abre un pull request.
- Si cambia el contrato de datos, se actualiza `web/src/lib/data.ts` y `docs/README-backend.md` en el mismo PR.
