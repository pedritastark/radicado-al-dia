import type { FastifyInstance } from 'fastify';
import { requiereSesion } from './auth.js';
import { cambiarResumenDiario, correoDiarioDisponible, darDeBaja, enviarResumen, esperaPrueba, preferencias } from '../servicios/correo-diario.js';

// Preferencias de la cuenta: el resumen diario por correo (solo al propio correo del abogado) y su baja.
export async function rutasPreferencias(app: FastifyInstance) {
  // Baja desde el enlace del correo: sin sesión, con el token aleatorio del usuario. Responde una página mínima.
  app.get<{ Params: { token: string } }>('/api/baja/:token', async (req, rep) => {
    const ok = darDeBaja(req.params.token);
    return rep.code(ok ? 200 : 404).type('text/html; charset=utf-8').header('Cache-Control', 'no-store').send(paginaBaja(ok));
  });

  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);

    priv.get('/api/preferencias', async (req) => preferencias(req.usuarioId));

    priv.patch<{ Body: { resumenDiario?: unknown } }>('/api/preferencias', async (req, rep) => {
      const activo = req.body?.resumenDiario;
      if (typeof activo !== 'boolean') return rep.code(400).send({ error: 'Envíe resumenDiario con true o false' });
      if (activo && !correoDiarioDisponible()) return rep.code(503).send({ error: 'El resumen por correo no está configurado en este servidor.' });
      return cambiarResumenDiario(req.usuarioId, activo);
    });

    // Uno ahora mismo, al propio correo. Máximo uno cada 10 minutos.
    priv.post('/api/preferencias/resumen/prueba', async (req, rep) => {
      if (!correoDiarioDisponible()) return rep.code(503).send({ error: 'El resumen por correo no está configurado en este servidor.' });
      const espera = esperaPrueba(req.usuarioId);
      if (espera > 0) return rep.code(429).send({ error: `Ya pediste uno de prueba hace poco. Puedes pedir otro en ${espera} ${espera === 1 ? 'minuto' : 'minutos'}.` });
      try {
        await enviarResumen(req.usuarioId, { prueba: true });
        return { ok: true };
      } catch (e: any) {
        req.log.error({ codigo: e?.code ?? e?.responseCode ?? 'error' }, 'Resumen de prueba falló');
        return rep.code(502).send({ error: 'No se pudo enviar el correo. Intenta más tarde.' });
      }
    });
  });
}

function paginaBaja(ok: boolean): string {
  const titulo = ok ? 'Listo: ya no recibirás el resumen diario' : 'El enlace no es válido';
  const texto = ok
    ? 'Desactivamos el resumen diario por correo. Puedes volver a activarlo cuando quieras desde LitiGO.'
    : 'No encontramos una suscripción con este enlace. Si sigues recibiendo el resumen, desactívalo desde LitiGO.';
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LitiGO · ${titulo}</title></head>
<body style="margin:0;font-family:Arial,Helvetica,sans-serif;color:#1a1f2b;background:#f4f5f7;">
<main style="max-width:480px;margin:0 auto;padding:48px 20px;line-height:1.5;">
<h1 style="font-size:22px;color:#14284b;margin:0 0 12px;">${titulo}</h1>
<p style="margin:0;">${texto}</p>
</main></body></html>`;
}
