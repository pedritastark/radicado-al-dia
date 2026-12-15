# LitiGO en una dirección fija

`scripts/jurado.sh` publica la app desde un equipo con un túnel cuya dirección cambia en cada arranque. Esta guía la deja en una **dirección fija**, que además hace posible el ingreso con Google y Microsoft, porque cada proveedor exige registrar la dirección de regreso.

## Cómo está armado

- Un **solo contenedor** (`Dockerfile` de la raíz) con el front (Next.js) y el backend (Fastify y SQLite).
- `scripts/nube.sh` arranca los dos. El backend escucha solo en `127.0.0.1:3001`, dentro del contenedor. Lo único público es el front, que le pasa `/api` al backend, igual que con el túnel. El ingreso solo con el correo no comprueba de quién es: por eso el backend no se expone.
- Corre en **modo jurado**: cada correo es una cuenta aparte que nace con una copia de los 22 procesos de demo. Se pueden agregar hasta 5 radicados reales, y "Revisar ahora" se puede usar una vez cada 10 minutos.
- En el primer arranque copia `backend/data/demo-jurado.db` a `DB_PATH` (por defecto `backend/data/jurado.db`).
- Si el backend o el front se detienen, el contenedor termina y la plataforma lo reinicia.
- La dirección pública sale de `RENDER_EXTERNAL_URL`. Fuera de Render se fija con `OAUTH_URL_BASE`.

## Render (recomendado)

1. La rama con estos archivos tiene que estar en GitHub (`origin`).
2. En Render: **New → Blueprint**, elegir el repositorio. Render lee `render.yaml` y crea el servicio `litigo`.
3. En el servicio, **Environment**: escribir las claves que se vayan a usar. Ninguna es obligatoria.
   - `CROMA_API_KEY`: sin ella, lo contencioso (SAMAI) no se consulta.
   - `ANTHROPIC_API_KEY`, `GOOGLE_*`, `MICROSOFT_*`, `TOKENS_LLAVE`, `SMTP_URL`, `CORREO_REMITENTE`: ver `docs/CLAVES.md`.
   - `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`, para los avisos del navegador: `npx web-push generate-vapid-keys`.
4. Con la dirección ya fija (`https://litigo-xxxx.onrender.com`), registrar en Google y Microsoft:
   - `https://<dirección>/api/oauth/google/callback` y `https://<dirección>/api/oauth/gmail/callback`
   - `https://<dirección>/api/oauth/microsoft/callback`

### Plan gratuito o de pago

| | `free` | `starter` + disco |
|---|---|---|
| Costo | 0 | unos 7 USD al mes más el disco |
| Si nadie entra en 15 minutos | se duerme; despertar toma cerca de un minuto | siempre encendido |
| Al reiniciar | la base vuelve a la demo limpia: se pierden las cuentas de los jueces y el Gmail conectado | se conserva todo |

Para pasar a `starter`, en `render.yaml` se cambia `plan` y se quitan los comentarios del disco y de `DB_PATH`.

**Antes de una evaluación con el plan `free`:** abrir la dirección unos minutos antes para despertarla.

## Probar el contenedor en el equipo

```bash
docker build -t litigo .
docker run --rm -p 3000:3000 -e PORT=3000 -e MODO_DATOS=fixtures litigo
# http://localhost:3000 · entrar con cualquier correo
```

Sin Docker, el mismo arranque (después de `npm ci` en `backend/` y `web/`, y de compilar el front con `NEXT_PUBLIC_API_URL="" NEXT_PUBLIC_DEMO_JURADO=1 npm run build`):

```bash
PORT=3100 DB_PATH=/tmp/litigo.db MODO_DATOS=fixtures bash scripts/nube.sh
```

## Riesgos conocidos

- **CPNU desde fuera de Colombia:** según el manual de Shelly, la CPNU podría exigir una IP colombiana. VIGILO la consulta desde Render, así que debería funcionar, pero hay que confirmarlo en el primer despliegue: agregar un radicado público y mirar la vista **Revisión**. Si la CPNU no responde desde Render, se sigue usando `jurado.sh`, que consulta desde Colombia.
- **Créditos de Croma:** los limitan el tope de 5 procesos por cuenta y la pausa de 10 minutos (`DEMO_MAX_PROCESOS`, `DEMO_MINUTOS_REVISION`).
- **Memoria del plan `free` (512 MB):** en un Mac, con tres cuentas abiertas, el backend usó unos 150 MB y el front unos 120 MB. En Linux puede variar, y una revisión en vivo de muchos procesos usa más. Si Render reinicia el servicio por falta de memoria, hay que pasar a `starter`.
