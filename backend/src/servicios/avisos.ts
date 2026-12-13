import * as webpush from 'web-push';
import { config } from '../config.js';
import { db, ahora, registrar } from '../db/index.js';
import { bandeja } from './bandeja.js';

// Avisos del navegador: cuando aparece algo urgente, llega una notificación del sistema aunque LitiGO esté cerrado.
// Es informativo: no reemplaza la notificación judicial. El texto lleva solo metadatos (tipo de actuación,
// clase y radicado corto, despacho), nunca nombres de las partes ni contenido del expediente.

export const pushActivo = () => Boolean(config.push.publica && config.push.privada);
if (pushActivo()) webpush.setVapidDetails(config.push.sujeto, config.push.publica, config.push.privada);

export interface Aviso {
  clave: string; // única por hecho: si el hecho cambia (otra fecha de vencimiento), es un aviso nuevo
  titulo: string;
  cuerpo: string;
  prioridad: number; // 0 = lo más urgente
}

// Mismas reglas que web/src/lib/estado-procesal.ts para reconocer una decisión del despacho.
const TERMINADO = /archivo definitivo|(?<!des)archiv(ado|ese|ar)\b|arch[ií]vese|terminaci[oó]n (del|de este) proceso|da por terminado|desistimiento(?! t[aá]cito)|aprueba (la )?(transacci[oó]n|conciliaci[oó]n)|conciliaci[oó]n aprobada|pago total|rechaza (la )?demanda|retiro de la demanda|devoluci[oó]n (a la )?entidad (de )?origen|remite .*corte constitucional/i;
const SUSPENDIDO = /suspen|interrup|prejudicialidad/i;
const DESPACHO = /al despacho|para sentencia|para fallo|para decidir|pendiente de fijar|pasa al juez/i;
const DECISION = /^(auto|providencia|sentencia|fallo)|\bauto\b|providencia|sentencia|estado|traslado|fijaci[oó]n en lista|admite|inadmite|decreta|niega|concede|resuelve|mandamiento/i;
const esDecision = (t: string) => TERMINADO.test(t) || SUSPENDIDO.test(t) || (DECISION.test(t) && !DESPACHO.test(t));

const TZ = 'America/Bogota';
const dia = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00-05:00` : iso).toLocaleDateString('en-CA', { timeZone: TZ });
const diaMes = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00-05:00` : iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: TZ }).replace('.', '');
const horaTxt = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
const diasHasta = (iso: string) => Math.round((Date.parse(`${dia(iso)}T12:00:00-05:00`) - Date.parse(`${dia(new Date().toISOString())}T12:00:00-05:00`)) / 86_400_000);

/** Lo urgente del abogado, igual que la tarjeta "Urgente" del resumen. */
export function avisosUrgentes(usuarioId: string): Aviso[] {
  const b = bandeja(usuarioId);
  const proceso = new Map(b.procesos.map((p: any) => [p.id, p]));
  const nombre = (p: any) => `${p.reserva ? 'Proceso reservado' : p.clase || 'Proceso'} ${p.id.slice(12, 16)}-${p.id.slice(16, 21)}`;
  const out: Aviso[] = [];

  // 1. Expediente que no se podrá abrir el día de la audiencia.
  for (const p of b.procesos as any[]) {
    const a = (b.audiencias as any[])
      .filter((x) => x.procesoId === p.id && diasHasta(x.fecha) >= 0 && diasHasta(x.fecha) <= 30)
      .sort((x, y) => x.fecha.localeCompare(y.fecha))[0];
    if (!a || p.solicitudAcceso) continue;
    const { estado, vence } = p.acceso;
    const titulo = estado === 'sin_acceso' ? 'Sin acceso al expediente para tu audiencia'
      : estado === 'vencido' ? 'Venció el acceso al expediente de tu audiencia'
      : vence && dia(vence) < dia(a.fecha) ? `El acceso al expediente vence el ${diaMes(vence)}, antes de tu audiencia` : null;
    if (!titulo) continue;
    out.push({
      clave: `riesgo:${p.id}:${a.id}:${estado}:${vence ?? ''}`, prioridad: 0,
      titulo,
      cuerpo: `${a.tipo} el ${diaMes(a.fecha)} a las ${horaTxt(a.fecha)} · ${nombre(p)} · ${p.despacho}`,
    });
  }

  // 2. Notificaciones dirigidas al abogado, sin revisar.
  for (const n of (b.novedades as any[]).filter((n) => n.paraTi && !n.leida && !n.archivada)) {
    const p = proceso.get(n.procesoId);
    if (!p) continue;
    out.push({ clave: `nov:${n.id}`, prioridad: 0, titulo: `Te notificaron: ${n.titulo}`, cuerpo: `${diaMes(n.fecha)} · ${nombre(p)} · ${p.despacho}` });
  }

  // 3. Respuesta del despacho a una tarea de espera.
  for (const t of (b.tareas as any[]).filter((t) => (t.estado === 'pendiente' || t.estado === 'en_curso') && (t.tipo === 'despacho' || t.tipo === 'cerrado'))) {
    const desde = dia(t.creada);
    const r = (b.novedades as any[])
      .filter((n) => n.procesoId === t.procesoId && n.tipo !== 'Expediente compartido' && n.fecha.slice(0, 10) > desde && esDecision(n.titulo))
      .sort((x, y) => x.fecha.localeCompare(y.fecha))[0];
    const p = proceso.get(t.procesoId);
    if (!r || !p) continue;
    out.push({ clave: `resp:${t.id}:${r.id}`, prioridad: 1, titulo: `Llegó respuesta a «${t.titulo}»`, cuerpo: `${r.titulo} · ${diaMes(r.fecha)} · ${nombre(p)}` });
  }

  // 4. Accesos vencidos o por vencer que aún no se piden: la meta del reto es avisar antes del vencimiento.
  for (const p of (b.procesos as any[]).filter((p) => !p.solicitudAcceso && (p.acceso.estado === 'por_vencer' || p.acceso.estado === 'vencido') && p.acceso.vence)) {
    if (out.some((a) => a.clave.startsWith(`riesgo:${p.id}:`))) continue;
    const vencido = p.acceso.estado === 'vencido';
    out.push({
      clave: `acc:${p.id}:${p.acceso.estado}:${p.acceso.vence}`, prioridad: vencido ? 1 : 2,
      titulo: vencido ? `Venció el acceso a un expediente` : `El acceso a un expediente vence el ${diaMes(p.acceso.vence)}`,
      cuerpo: `${nombre(p)} · ${p.despacho}. Pide uno nuevo desde LitiGO.`,
    });
  }
  return out.sort((a, b) => a.prioridad - b.prioridad);
}

interface Suscripcion { endpoint: string; p256dh: string; auth: string }

async function enviar(usuarioId: string, cuerpo: { title: string; body: string; tag: string; url: string }): Promise<number> {
  const subs = db.prepare('SELECT endpoint, p256dh, auth FROM push_suscripciones WHERE usuario_id = ?').all(usuarioId) as Suscripcion[];
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(cuerpo), { TTL: 24 * 3600 });
      ok++;
    } catch (e: any) {
      // 404/410: el navegador retiró el permiso o la suscripción venció.
      if (e?.statusCode === 404 || e?.statusCode === 410) db.prepare('DELETE FROM push_suscripciones WHERE endpoint = ?').run(s.endpoint);
      else console.error('Aviso push:', e?.statusCode ?? e);
    }
  }
  return ok;
}

const MAX_SUELTOS = 3;

/**
 * Envía lo urgente que aún no se avisó. Hasta 3 avisos sueltos; si hay más, uno que los resume.
 * Con marcarSolo, registra lo actual como avisado sin enviarlo (al activar, para no repetir lo que ya ve en pantalla).
 */
export async function enviarAvisosNuevos(usuarioId: string, { marcarSolo = false } = {}): Promise<number> {
  if (!pushActivo()) return 0;
  const tiene = db.prepare('SELECT 1 FROM push_suscripciones WHERE usuario_id = ? LIMIT 1').get(usuarioId);
  if (!tiene) return 0;
  const ya = new Set((db.prepare('SELECT clave FROM avisos_push WHERE usuario_id = ?').all(usuarioId) as { clave: string }[]).map((x) => x.clave));
  const nuevos = avisosUrgentes(usuarioId).filter((a) => !ya.has(a.clave));
  const marcar = db.prepare('INSERT OR IGNORE INTO avisos_push (usuario_id, clave, enviado) VALUES (?,?,?)');
  if (marcarSolo) {
    for (const a of nuevos) marcar.run(usuarioId, a.clave, ahora());
    return 0;
  }
  let enviados = 0;
  for (const a of nuevos.slice(0, MAX_SUELTOS)) enviados += await enviar(usuarioId, { title: a.titulo, body: a.cuerpo, tag: a.clave, url: '/bandeja' });
  const resto = nuevos.length - MAX_SUELTOS;
  if (resto > 0) enviados += await enviar(usuarioId, { title: `Y ${resto} ${resto === 1 ? 'aviso urgente más' : 'avisos urgentes más'}`, body: 'Ábrelos en el resumen de LitiGO.', tag: 'resumen', url: '/bandeja' });
  for (const a of nuevos) marcar.run(usuarioId, a.clave, ahora());
  if (nuevos.length) registrar(usuarioId, 'avisos_push', { nuevos: nuevos.length, entregas: enviados });
  return enviados;
}

export function guardarSuscripcion(usuarioId: string, s: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }): boolean {
  if (!s?.endpoint?.startsWith('https://') || !s.keys?.p256dh || !s.keys?.auth) return false;
  db.prepare(`INSERT INTO push_suscripciones (endpoint, usuario_id, p256dh, auth, creada) VALUES (?,?,?,?,?)
    ON CONFLICT (endpoint) DO UPDATE SET usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth`)
    .run(s.endpoint, usuarioId, s.keys.p256dh, s.keys.auth, ahora());
  registrar(usuarioId, 'avisos_activados');
  return true;
}

export function quitarSuscripcion(usuarioId: string, endpoint: string) {
  db.prepare('DELETE FROM push_suscripciones WHERE usuario_id = ? AND endpoint = ?').run(usuarioId, endpoint);
}

/** Prueba desde la app: el aviso más urgente de ahora (aunque ya se haya enviado) o uno de confirmación. */
export async function avisoDePrueba(usuarioId: string): Promise<number> {
  const a = avisosUrgentes(usuarioId)[0];
  return enviar(usuarioId, a
    ? { title: a.titulo, body: a.cuerpo, tag: `prueba:${a.clave}`, url: '/bandeja' }
    : { title: 'Avisos de LitiGO activos', body: 'Te avisaremos aquí cuando llegue algo urgente.', tag: 'prueba', url: '/bandeja' });
}
