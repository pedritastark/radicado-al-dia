import type { FastifyInstance } from 'fastify';
import { requiereSesion } from './auth.js';
import { AccesoInvalido, borrarAccesoManual, leerCorreoPegado, MAX_TEXTO_PEGADO, registrarAccesoManual } from '../servicios/accesos-manuales.js';

// Enlaces de expediente registrados a mano (servicios/accesos-manuales.ts).
export async function rutasAccesos(app: FastifyInstance) {
  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);

    priv.post<{ Body: { radicado?: string; enlace?: string; vence?: string | null; recibido?: string | null } }>('/api/accesos', async (req, rep) => {
      const b = req.body ?? {};
      try {
        return { ok: true, ...registrarAccesoManual(req.usuarioId, { radicado: b.radicado ?? '', enlace: b.enlace ?? '', vence: b.vence, recibido: b.recibido }) };
      } catch (e) {
        if (!(e instanceof AccesoInvalido)) throw e;
        return rep.code(e.message === 'Agregue primero el proceso' ? 404 : 400).send({ error: e.message });
      }
    });

    // Lee un correo pegado y devuelve lo que encontró para llenar el formulario. No guarda el texto ni lo registra.
    priv.post<{ Body: { texto?: unknown } }>('/api/accesos/leer', async (req, rep) => {
      const texto = req.body?.texto;
      if (typeof texto !== 'string' || !texto.trim()) return rep.code(400).send({ error: 'Pegue el texto del correo' });
      if (texto.length > MAX_TEXTO_PEGADO) return rep.code(400).send({ error: 'El texto es demasiado largo: pegue solo el correo del despacho' });
      return leerCorreoPegado(texto);
    });

    priv.delete<{ Params: { id: string } }>('/api/accesos/:id', async (req, rep) => {
      if (!borrarAccesoManual(req.usuarioId, req.params.id)) return rep.code(404).send({ error: 'Solo se pueden quitar los enlaces que registraste tú' });
      return { ok: true };
    });
  });
}
