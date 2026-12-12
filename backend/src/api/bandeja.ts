import type { FastifyInstance } from 'fastify';
import { db, ahora, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { ingresar, requiereSesion } from './auth.js';
import { asegurarProceso } from '../servicios/procesos.js';
import { actualizadoHacePoco, iniciarCorrida } from '../servicios/sync.js';
import { borradorPedirAcceso } from '../servicios/borrador.js';
import { bandeja, corridasB, marcarNovedad, procesosB } from '../servicios/bandeja.js';

// Rutas del front del equipo (formato en README.md).
export async function rutasBandeja(app: FastifyInstance) {
  // Entra solo con el correo: el código del SGDE lo valida el SGDE, no esta app.
  app.post<{ Body: { correo?: string } }>('/api/auth/correo', async (req, rep) => {
    const correo = req.body?.correo?.trim() ?? '';
    if (!/^\S+@\S+\.\S+$/.test(correo)) return rep.code(400).send({ error: 'Escriba un correo válido' });
    const { token, usuario } = await ingresar(correo);
    if (!actualizadoHacePoco(usuario.id)) iniciarCorrida(usuario.id, 'ingreso');
    return { ok: true, sesion: token, usuario: { nombre: usuario.nombre ?? '', correo: usuario.correo, tarjeta: null } };
  });

  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);

    priv.post('/api/auth/salir', async (req) => {
      db.prepare('DELETE FROM sesiones WHERE token = ?').run((req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''));
      return { ok: true };
    });

    priv.get('/api/bandeja', async (req) => bandeja(req.usuarioId));

    priv.patch<{ Params: { id: string }; Body: { leida?: boolean; archivada?: boolean } }>('/api/novedades/:id', async (req, rep) => {
      const { leida, archivada } = req.body ?? {};
      const valido = [leida, archivada].every((x) => x === undefined || typeof x === 'boolean') && (leida !== undefined || archivada !== undefined);
      if (!valido) return rep.code(400).send({ error: 'Envíe leida o archivada, con true o false' });
      if (!marcarNovedad(req.usuarioId, req.params.id, { leida, archivada })) return rep.code(404).send({ error: 'No está en sus novedades' });
      return { ok: true };
    });
    priv.post('/api/novedades/leer-todas', async (req) => {
      db.prepare('UPDATE eventos SET visto = 1 WHERE usuario_id = ?').run(req.usuarioId);
      return { ok: true };
    });

    // Sin cuerpo devuelve el borrador. Con { enviada: true } guarda la fecha en que el abogado dice que lo envió: la app nunca envía.
    priv.post<{ Params: { id: string }; Body: { enviada?: boolean } | undefined }>('/api/procesos/:id/solicitud-acceso', async (req, rep) => {
      const radicado = req.params.id;
      if (!procesosB(req.usuarioId).some((p) => p.id === radicado)) return rep.code(404).send({ error: 'No está en sus procesos' });
      if (req.body?.enviada === true) {
        const enviada = ahora();
        db.prepare('UPDATE procesos SET acceso_pedido = ? WHERE usuario_id = ? AND radicado = ?').run(enviada, req.usuarioId, radicado);
        registrar(req.usuarioId, 'acceso_pedido', { radicado });
        return { enviada };
      }
      const acceso = db.prepare('SELECT id FROM accesos WHERE usuario_id = ? AND radicado = ? ORDER BY enviado DESC LIMIT 1').get(req.usuarioId, radicado) as any;
      return borradorPedirAcceso(req.usuarioId, acceso?.id ?? null, radicado);
    });

    priv.post<{ Body: { modo?: string } | undefined }>('/api/corridas', async (req) => {
      iniciarCorrida(req.usuarioId, 'manual');
      return corridasB(req.usuarioId)[0];
    });

    // Trazabilidad: solo el tipo de recurso y su id, nunca texto libre.
    priv.post<{ Body: { recurso?: string; id?: string } }>('/api/bitacora', async (req, rep) => {
      const { recurso, id } = req.body ?? {};
      if (!/^[a-z_]{1,30}$/.test(recurso ?? '') || !/^[\w-]{1,80}$/.test(id ?? '')) return rep.code(400).send({ error: 'Faltan recurso e id' });
      registrar(req.usuarioId, `ver_${recurso}`, { id });
      return { ok: true };
    });
  });
}

// "Agregar por radicado": devuelve el proceso y lo revisa por detrás.
export function agregarProceso(usuarioId: string, texto: string) {
  const info = parsear(texto);
  if (!info) return null;
  const nuevo = !db.prepare('SELECT 1 FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, info.radicado);
  asegurarProceso(usuarioId, info.radicado, 'manual');
  if (nuevo) iniciarCorrida(usuarioId, 'agregar', info.radicado);
  return procesosB(usuarioId).find((p) => p.id === info.radicado) ?? null;
}
