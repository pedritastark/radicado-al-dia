import type { FastifyInstance } from 'fastify';
import { AVISO_IA, aceptarPropuesta, descartarPropuesta, propuestasDe } from '../servicios/citaciones.js';

// Audiencias que la IA encontró en los autos. Solo propuestas: entran a la agenda cuando la abogada las acepta.
// Se registra dentro del bloque con sesión de rutas.ts: cada usuario solo ve y decide las suyas.
export function rutasPropuestas(priv: FastifyInstance) {
  priv.get('/api/propuestas', async (req) => ({ aviso: AVISO_IA, propuestas: propuestasDe(req.usuarioId) }));

  // { hora: "HH:MM" } solo hace falta si el auto no la daba.
  priv.post<{ Params: { id: string }; Body: { hora?: string } | undefined }>('/api/propuestas/:id/aceptar', async (req, rep) => {
    const r = aceptarPropuesta(req.usuarioId, req.params.id, req.body?.hora ?? null);
    return r.ok ? r : rep.code(r.codigo).send({ error: r.error });
  });

  priv.post<{ Params: { id: string } }>('/api/propuestas/:id/descartar', async (req, rep) => {
    const r = descartarPropuesta(req.usuarioId, req.params.id);
    return r.ok ? r : rep.code(r.codigo).send({ error: r.error });
  });
}
