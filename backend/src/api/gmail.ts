import type { FastifyInstance, FastifyReply } from 'fastify';
import { config } from '../config.js';
import { requiereSesion } from './auth.js';
import { completarConsentimiento, crearPase, desconectarGmail, gmailConfigurado, urlConsentimiento, usarPase } from '../correo/gmail.js';
import { borradoresDeMensaje, estadoGmail, iniciarBusqueda } from '../servicios/gmail.js';

// Gmail de solo lectura (formato en docs/README-backend.md, "Gmail conectado").
//
// Conectar es una navegación del navegador hacia Google y no puede llevar el encabezado Authorization. Por eso el
// front pide primero un pase con su sesión (POST /api/gmail/pase) y navega con él a GET /api/gmail/conectar. El pase
// es aleatorio, de un solo uso, vence en un minuto y solo sirve para empezar el consentimiento de esa usuaria: la
// sesión nunca va en una URL (no queda en el historial, en los registros ni en el Referer).
// Estas dos rutas y el regreso de Google no se registran en el log (llevan el pase o el código en la URL).
const SIN_LOG = { logLevel: 'warn' as const };
const volver = (rep: FastifyReply, resultado: string) =>
  rep.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer').redirect(`${config.oauth.urlBase}/bandeja?gmail=${resultado}`);
const NO_CONFIGURADO = 'La conexión con Gmail no está configurada en el servidor.';

export async function rutasGmail(app: FastifyInstance) {
  app.get<{ Querystring: { pase?: string; automatico?: string } }>('/api/gmail/conectar', SIN_LOG, async (req, rep) => {
    if (!gmailConfigurado()) return rep.code(503).send({ error: NO_CONFIGURADO });
    const usuarioId = usarPase(String(req.query.pase ?? ''));
    if (!usuarioId) return volver(rep, 'vencido');
    const { url } = urlConsentimiento(usuarioId, req.query.automatico === '1');
    return rep.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer').redirect(url);
  });

  // Redirect URI que se registra en Google: {OAUTH_URL_BASE}/api/oauth/gmail/callback
  app.get<{ Querystring: { state?: string; code?: string; error?: string } }>('/api/oauth/gmail/callback', SIN_LOG, async (req, rep) => {
    const { usuarioId, resultado } = await completarConsentimiento(req.query ?? {});
    // Al conectar se lee el buzón de una vez, por detrás: la pantalla muestra "Leyendo…" y luego el resultado.
    if (usuarioId && resultado === 'conectado') iniciarBusqueda(usuarioId);
    return volver(rep, resultado);
  });

  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);

    priv.post('/api/gmail/pase', async (req, rep) => {
      if (!gmailConfigurado()) return rep.code(503).send({ error: NO_CONFIGURADO });
      return { pase: crearPase(req.usuarioId) };
    });

    priv.get('/api/gmail/estado', async (req) => estadoGmail(req.usuarioId));

    priv.post('/api/gmail/buscar', async (req, rep) => {
      const e = estadoGmail(req.usuarioId);
      if (!e.conectado) return rep.code(409).send({ error: 'Conecte su Gmail para buscar en él.' });
      if (!e.leyendo) iniciarBusqueda(req.usuarioId);
      return { iniciada: true };
    });

    priv.post('/api/gmail/desconectar', async (req) => ({ ok: true, ...(await desconectarGmail(req.usuarioId)) }));

    priv.get<{ Querystring: { mensaje?: string } }>('/api/gmail/borradores', async (req, rep) => {
      const r = req.query.mensaje ? borradoresDeMensaje(req.usuarioId, req.query.mensaje) : null;
      return r ?? rep.code(404).send({ error: 'Ese correo no tiene respuestas de trámite.' });
    });
  });
}
