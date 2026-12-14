# Encender IA, Google, Microsoft, Gmail y el resumen por correo

Todo está construido. Cada función se enciende sola cuando su clave está en `backend/.env` (las variables ya están ahí, vacías). Sin clave, la función no aparece y la app sigue igual.

```bash
cd backend
npm run claves              # qué está encendido, qué falta y qué URIs registrar (no muestra valores)
npm run claves -- --probar  # además prueba Anthropic y el SMTP sin gastar ni enviar correos
```

Después de cambiar `.env`, reinicia el backend. El front no se recompila: pregunta al backend qué está encendido (`GET /api/capacidades`).

| Función | Variables | Dónde se consiguen |
|---|---|---|
| Lectura de autos, asistente del caso, lectura de correos con IA | `ANTHROPIC_API_KEY` | platform.claude.com → API keys |
| Ingreso con Google + Gmail de solo lectura | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Cloud → Credenciales → ID de cliente OAuth (Aplicación web). Habilitar **Gmail API**; pantalla de consentimiento en modo Prueba con los correos del equipo como usuarios de prueba y el alcance `gmail.readonly` |
| Ingreso con Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` (`MICROSOFT_TENANT=common`) | entra.microsoft.com → Registros de aplicaciones → Nuevo registro (cuentas de organización y personales), plataforma Web |
| Resumen diario por correo (9:15 a. m., días hábiles, solo a quien lo active) | `SMTP_URL`, `CORREO_REMITENTE` | Cualquier SMTP. Gmail: contraseña de aplicación → `smtps://tu.correo%40gmail.com:CLAVE_APP@smtp.gmail.com:465` |
| Revisión automática de Gmail | `TOKENS_LLAVE` | Ya generada en este equipo. En otro: `openssl rand -base64 32` |

**URIs de redirección** (deben coincidir con `OAUTH_URL_BASE`, que en local es `http://localhost:3000`):

- Google: `http://localhost:3000/api/oauth/google/callback` y `http://localhost:3000/api/oauth/gmail/callback`
- Microsoft: `http://localhost:3000/api/oauth/microsoft/callback`

Si el front se publica en otra dirección (túnel, Vercel), cambia `OAUTH_URL_BASE` y registra las mismas rutas con esa dirección. El túnel del jurado cambia de URL en cada arranque: ahí se sigue entrando con el correo.

Detalle de cada función: `docs/README-backend.md` (secciones del asistente, propuestas de audiencia, Gmail, resumen por correo y sección 10, Google y Microsoft).
