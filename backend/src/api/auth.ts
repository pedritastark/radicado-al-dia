import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { verificarAbogado } from '../connectors/croma/apoyo.js';

declare module 'fastify' {
  interface FastifyRequest { usuarioId: string }
}

// Ingreso con el correo inscrito (el mismo al que llegan expedientes y notificaciones) y la cédula.
// Para el demo no hay contraseña: en producción, el ingreso es el OAuth del propio buzón (Google o Microsoft).
const limiteSesion = () => new Date(Date.now() - config.sesionHoras * 3_600_000).toISOString();

export async function ingresar(correo: string, cedula?: string, nombre?: string) {
  const c = correo.trim().toLowerCase();
  let usuario = db.prepare('SELECT * FROM usuarios WHERE correo = ?').get(c) as any;
  let sirna: string | null = null;
  if (cedula && config.modoDatos === 'vivo') {
    try { const v = await verificarAbogado(cedula); sirna = v.inscrito ? (v.estado ?? 'inscrito') : 'no_inscrito'; nombre = nombre ?? v.nombre ?? undefined; }
    catch { sirna = 'no_verificado'; }
  }
  if (!usuario) {
    const id = nuevoId();
    db.prepare('INSERT INTO usuarios (id, correo, cedula, nombre, sirna_estado, creado) VALUES (?,?,?,?,?,?)')
      .run(id, c, cedula ?? null, nombre ?? null, sirna ?? 'no_verificado', ahora());
    usuario = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
  }
  db.prepare('DELETE FROM sesiones WHERE creado <= ?').run(limiteSesion());
  const token = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sesiones (token, usuario_id, creado) VALUES (?,?,?)').run(token, usuario.id, ahora());
  registrar(usuario.id, 'ingreso', { sirna: usuario.sirna_estado });
  return { token, usuario: { id: usuario.id, correo: usuario.correo, nombre: usuario.nombre, sirnaEstado: usuario.sirna_estado } };
}

export async function requiereSesion(req: FastifyRequest, rep: FastifyReply) {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const s = token ? (db.prepare('SELECT usuario_id FROM sesiones WHERE token = ? AND creado > ?').get(token, limiteSesion()) as any) : null;
  if (!s) return rep.code(401).send({ error: 'La sesión venció: ingrese de nuevo' });
  req.usuarioId = s.usuario_id;
}
