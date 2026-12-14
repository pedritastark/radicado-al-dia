import type { FastifyInstance } from 'fastify';
import { db, ahora, nuevoId, registrar } from '../db/index.js';
import { ETAPAS } from '../domain/bandeja.js';
import { hoyBogota } from '../domain/fechas.js';
import { parsear } from '../domain/radicado.js';
import { ingresar, requiereSesion } from './auth.js';
import { asegurarProceso } from '../servicios/procesos.js';
import { actualizadoHacePoco, iniciarCorrida } from '../servicios/sync.js';
import { borradorPedirAcceso } from '../servicios/borrador.js';
import { config } from '../config.js';
import { avisoDePrueba, enviarAvisosNuevos, guardarSuscripcion, pushActivo, quitarSuscripcion } from '../servicios/avisos.js';
import { avisoEspera, avisoTope, modoJurado, puedeAgregar, puedeRevisar, sembrarCuenta } from '../servicios/jurado.js';
import { ESTADOS_TAREA, TIPOS_TAREA, bandeja, corridasB, marcarNovedad, procesosB } from '../servicios/bandeja.js';
import { metricas } from '../servicios/metricas.js';

// Rutas del front del equipo (formato en README.md).
export async function rutasBandeja(app: FastifyInstance) {
  // Entra solo con el correo: el código del SGDE lo valida el SGDE, no esta app.
  app.post<{ Body: { correo?: string } }>('/api/auth/correo', async (req, rep) => {
    const correo = req.body?.correo?.trim() ?? '';
    if (!/^\S+@\S+\.\S+$/.test(correo)) return rep.code(400).send({ error: 'Escriba un correo válido' });
    const { token, usuario } = await ingresar(correo);
    sembrarCuenta(usuario.id);
    if (!modoJurado && !actualizadoHacePoco(usuario.id)) iniciarCorrida(usuario.id, 'ingreso');
    return { ok: true, sesion: token, usuario: { nombre: usuario.nombre ?? '', correo: usuario.correo, tarjeta: null } };
  });

  app.register(async (priv) => {
    priv.addHook('preHandler', requiereSesion);

    priv.post('/api/auth/salir', async (req) => {
      db.prepare('DELETE FROM sesiones WHERE token = ?').run((req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''));
      return { ok: true };
    });

    priv.get('/api/bandeja', async (req) => bandeja(req.usuarioId));
    // "Fuentes y despachos" (vista de Revisión): cifras informativas de los procesos del usuario. Solo lectura.
    priv.get('/api/metricas', async (req) => metricas(req.usuarioId));

    // Avisos del navegador (Web Push). La clave pública se entrega al navegador para suscribirse.
    priv.get('/api/push/clave', async (_req, rep) => (pushActivo() ? { clave: config.push.publica } : rep.code(503).send({ error: 'Los avisos no están configurados en el servidor' })));
    priv.post<{ Body: { suscripcion?: any } }>('/api/push/suscripcion', async (req, rep) => {
      if (!guardarSuscripcion(req.usuarioId, req.body?.suscripcion)) return rep.code(400).send({ error: 'Suscripción no válida' });
      // Lo urgente de ahora ya está en pantalla: se marca como avisado y se confirma con un solo aviso de prueba.
      await enviarAvisosNuevos(req.usuarioId, { marcarSolo: true });
      return { ok: true, entregas: await avisoDePrueba(req.usuarioId) };
    });
    priv.post<{ Body: { endpoint?: string } }>('/api/push/quitar', async (req) => {
      if (req.body?.endpoint) quitarSuscripcion(req.usuarioId, req.body.endpoint);
      return { ok: true };
    });
    priv.post('/api/push/prueba', async (req) => ({ entregas: await avisoDePrueba(req.usuarioId) }));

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

    // Estrella: el abogado destaca los procesos que quiere ver primero.
    priv.patch<{ Params: { id: string }; Body: { destacado?: boolean } }>('/api/procesos/:id', async (req, rep) => {
      if (typeof req.body?.destacado !== 'boolean') return rep.code(400).send({ error: 'Envíe destacado con true o false' });
      const r = db.prepare('UPDATE procesos SET destacado = ? WHERE usuario_id = ? AND radicado = ?').run(req.body.destacado ? 1 : 0, req.usuarioId, req.params.id);
      if (!r.changes) return rep.code(404).send({ error: 'No está en sus procesos' });
      return { ok: true };
    });

    // Un memorial o solicitud que el abogado radicó por fuera (en ventanilla, presencial) y ninguna fuente reportó.
    // Solo metadatos: qué es, en qué etapa va y desde cuándo. Ninguna fuente la sobrescribe (fuente = 'manual').
    priv.post<{ Body: { radicado?: string; asunto?: string; etapa?: string; fecha?: string } }>('/api/solicitudes', async (req, rep) => {
      const { radicado = '', asunto = '', etapa = 'radicada', fecha = '' } = req.body ?? {};
      if (!procesosB(req.usuarioId).some((p) => p.id === radicado)) return rep.code(404).send({ error: 'Agregue primero el proceso' });
      if (!ETAPAS.includes(etapa as any)) return rep.code(400).send({ error: 'Etapa no válida' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha > hoyBogota()) return rep.code(400).send({ error: 'La fecha debe ser de hoy o anterior' });
      const nombre = asunto.trim().slice(0, 120);
      if (!nombre) return rep.code(400).send({ error: 'Escriba qué radicó' });
      db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, actualizado) VALUES (?,?,?,?,?,?,?,?)`)
        .run(nuevoId(), req.usuarioId, radicado, nombre, etapa, JSON.stringify({ [etapa]: fecha }), 'manual', ahora());
      registrar(req.usuarioId, 'solicitud_manual', { radicado });
      return { ok: true };
    });

    // Audiencia que llegó por otro medio (presencial, llamada del despacho): la anota el abogado.
    priv.post<{ Body: { radicado?: string; tipo?: string; fecha?: string; hora?: string; modalidad?: string; lugar?: string } }>('/api/audiencias', async (req, rep) => {
      const { radicado = '', tipo = '', fecha = '', hora = '', modalidad = '', lugar = '' } = req.body ?? {};
      if (!procesosB(req.usuarioId).some((p) => p.id === radicado)) return rep.code(404).send({ error: 'Agregue primero el proceso' });
      const nombre = tipo.trim().slice(0, 120);
      if (!nombre) return rep.code(400).send({ error: 'Escriba qué audiencia es' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoyBogota()) return rep.code(400).send({ error: 'La fecha debe ser de hoy en adelante' });
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return rep.code(400).send({ error: 'Hora no válida' });
      if (modalidad !== 'virtual' && modalidad !== 'presencial') return rep.code(400).send({ error: 'Modalidad no válida' });
      const sitio = lugar.trim().slice(0, 300);
      if (modalidad === 'virtual' && sitio && !/^https:\/\/\S+$/.test(sitio)) return rep.code(400).send({ error: 'El enlace de la sala debe empezar por https://' });
      const id = nuevoId();
      db.prepare(`INSERT INTO audiencias (id, usuario_id, radicado, fecha_hora, tipo, enlace, lugar, fuente, id_externo) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(id, req.usuarioId, radicado, `${fecha}T${hora}:00-05:00`, nombre, modalidad === 'virtual' ? sitio || null : null, modalidad === 'presencial' ? sitio || 'Presencial' : null, 'manual', id);
      registrar(req.usuarioId, 'audiencia_manual', { radicado });
      return { ok: true, id };
    });

    // Tareas del abogado sobre sus procesos. La fecha "para cuándo" la pone él: la app no calcula términos.
    const FECHA = /^\d{4}-\d{2}-\d{2}$/;
    priv.post<{ Body: { radicado?: string; titulo?: string; tipo?: string | null; nota?: string; vence?: string | null } }>('/api/tareas', async (req, rep) => {
      const { radicado = '', titulo = '', tipo = null, nota = '', vence = null } = req.body ?? {};
      if (tipo !== null && !TIPOS_TAREA.includes(tipo as any)) return rep.code(400).send({ error: 'Tipo de tarea no válido' });
      if (!procesosB(req.usuarioId).some((p) => p.id === radicado)) return rep.code(404).send({ error: 'Agregue primero el proceso' });
      const nombre = titulo.trim().slice(0, 160);
      if (!nombre) return rep.code(400).send({ error: 'Escriba la tarea' });
      if (vence !== null && !FECHA.test(vence)) return rep.code(400).send({ error: 'Fecha no válida' });
      const id = nuevoId();
      const t = ahora();
      db.prepare('INSERT INTO tareas (id, usuario_id, radicado, titulo, tipo, nota, vence, estado, creada, actualizada, historial) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, req.usuarioId, radicado, nombre, tipo, nota.trim().slice(0, 1000) || null, vence, 'pendiente', t, t, JSON.stringify([{ estado: 'pendiente', fecha: t }]));
      registrar(req.usuarioId, 'tarea_creada', { id, radicado });
      return { ok: true, id };
    });
    priv.patch<{ Params: { id: string }; Body: { estado?: string; titulo?: string; nota?: string | null; vence?: string | null } }>('/api/tareas/:id', async (req, rep) => {
      const t = db.prepare('SELECT * FROM tareas WHERE id = ? AND usuario_id = ?').get(req.params.id, req.usuarioId) as any;
      if (!t) return rep.code(404).send({ error: 'No está en sus tareas' });
      const { estado, titulo, nota, vence } = req.body ?? {};
      if (estado !== undefined && !ESTADOS_TAREA.includes(estado as any)) return rep.code(400).send({ error: 'Estado no válido' });
      if (vence !== undefined && vence !== null && !FECHA.test(vence)) return rep.code(400).send({ error: 'Fecha no válida' });
      if (titulo !== undefined && !titulo.trim()) return rep.code(400).send({ error: 'Escriba la tarea' });
      const cuando = ahora();
      const historial = JSON.parse(t.historial) as { estado: string; fecha: string }[];
      if (estado !== undefined && estado !== t.estado) historial.push({ estado, fecha: cuando });
      else if (titulo !== undefined || nota !== undefined || vence !== undefined) historial.push({ estado: 'editada', fecha: cuando });
      db.prepare('UPDATE tareas SET estado = ?, titulo = ?, nota = ?, vence = ?, actualizada = ?, historial = ? WHERE id = ?').run(
        estado ?? t.estado, titulo !== undefined ? titulo.trim().slice(0, 160) : t.titulo, nota !== undefined ? (nota ?? '').trim().slice(0, 1000) || null : t.nota,
        vence !== undefined ? vence : t.vence, cuando, JSON.stringify(historial), t.id);
      registrar(req.usuarioId, 'tarea_cambiada', { id: t.id, ...(estado ? { estado } : {}) });
      return { ok: true };
    });

    priv.post<{ Body: { modo?: string } | undefined }>('/api/corridas', async (req, rep) => {
      if (!puedeRevisar(req.usuarioId)) return rep.code(429).send({ error: avisoEspera });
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

// Importar desde un archivo: el front lee el archivo en el navegador y manda solo la lista de radicados.
// Idea tomada de VIGILO (MIT): del archivo no se guarda nada más que el radicado.
export const MAX_LOTE = 500;
export interface ResultadoLote {
  agregados: string[];
  yaEstaban: string[];
  /** No se agregaron por el tope del modo jurado. */
  sinCupo: string[];
  invalidos: number;
  aviso?: string;
}

export function agregarLote(usuarioId: string, textos: unknown[]): ResultadoLote {
  const r: ResultadoLote = { agregados: [], yaEstaban: [], sinCupo: [], invalidos: 0 };
  const vistos = new Set<string>();
  const yaEsta = db.prepare('SELECT 1 FROM procesos WHERE usuario_id = ? AND radicado = ?');
  db.transaction(() => {
    for (const t of textos) {
      const info = typeof t === 'string' ? parsear(t) : null;
      if (!info) { r.invalidos++; continue; }
      if (vistos.has(info.radicado)) continue;
      vistos.add(info.radicado);
      if (yaEsta.get(usuarioId, info.radicado)) { r.yaEstaban.push(info.radicado); continue; }
      // El tope se mira en cada uno: cuenta también los que se acaban de agregar.
      if (!puedeAgregar(usuarioId)) { r.sinCupo.push(info.radicado); continue; }
      asegurarProceso(usuarioId, info.radicado, 'manual');
      r.agregados.push(info.radicado);
    }
  })();
  if (r.sinCupo.length) r.aviso = avisoTope;
  // Una sola revisión por detrás para todos los nuevos, no una por radicado.
  if (r.agregados.length) iniciarCorrida(usuarioId, 'agregar', r.agregados);
  registrar(usuarioId, 'importar_procesos', { agregados: r.agregados.length, yaEstaban: r.yaEstaban.length, sinCupo: r.sinCupo.length, invalidos: r.invalidos });
  return r;
}
