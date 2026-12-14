import type { FastifyInstance } from 'fastify';
import { ErrorAsistente, preguntar } from '../servicios/asistente.js';

// Asistente del caso. Se registra dentro del bloque con sesión de rutas.ts: req.usuarioId ya está.
export async function rutasAsistente(priv: FastifyInstance) {
  priv.post<{ Params: { radicado: string }; Body: { pregunta?: unknown; historial?: unknown } }>(
    '/api/procesos/:radicado/preguntar',
    async (req, rep) => {
      try {
        return await preguntar(req.usuarioId, req.params.radicado, req.body?.pregunta, req.body?.historial);
      } catch (e) {
        if (e instanceof ErrorAsistente) return rep.code(e.codigo).send({ error: e.message });
        throw e;
      }
    },
  );
}
