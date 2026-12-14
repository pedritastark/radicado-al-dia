import * as webpush from 'web-push';
import { config } from '../config.js';
import { db, ahora, registrar } from '../db/index.js';
import { bandeja } from './bandeja.js';
import { hitosDeHoy, type Hito, type TipoVencimiento } from '../domain/cadencia.js';
import { hoyBogota } from '../domain/fechas.js';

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
  grupo?: 'decisiones'; // se avisan juntas en un solo aviso, el del siguiente resumen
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

// Prioridad de cada hito de la cadencia: lo de hoy y lo vencido primero; el de 7 días, al final.
const PRIORIDAD_HITO: Record<Hito, number> = { vencido: 1, hoy: 0, anterior: 1, faltan3: 2, faltan7: 3 };

/** Lo urgente del abogado, igual que la tarjeta "Urgente" del resumen. `hoy` (YYYY-MM-DD, Bogotá) se fija en las pruebas. */
export function avisosUrgentes(usuarioId: string, hoy = hoyBogota()): Aviso[] {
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
      cuerpo: `${p.reserva ? 'Audiencia' : a.tipo} el ${diaMes(a.fecha)} a las ${horaTxt(a.fecha)} · ${nombre(p)} · ${p.despacho}`,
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

  // 4. Recordatorios de fechas que ya existen: audiencias, vencimiento del enlace y fechas de las tareas, en los
  // hitos de domain/cadencia.ts (7 y 3 días antes, el día hábil anterior, el mismo día y una vez ya vencido).
  // Son fechas registradas por el despacho o por el abogado; aquí no se calcula ningún término.
  type Ref = { tipo: TipoVencimiento; fecha: string; hecho?: boolean; p: any; ref: string; titulo: string; cuerpo: string };
  const fechas: Ref[] = [];
  for (const a of b.audiencias as any[]) {
    const p = proceso.get(a.procesoId);
    if (p) fechas.push({ tipo: 'audiencia', fecha: a.fecha, p, ref: a.id, titulo: '', cuerpo: `${p.reserva ? 'Audiencia' : a.tipo} el ${diaMes(a.fecha)} a las ${horaTxt(a.fecha)} · ${nombre(p)} · ${p.despacho}. Fecha de la citación.` });
  }
  for (const p of (b.procesos as any[]).filter((p) => p.acceso.vence && (p.acceso.estado === 'vigente' || p.acceso.estado === 'por_vencer' || p.acceso.estado === 'vencido'))) {
    fechas.push({
      tipo: 'enlace', fecha: p.acceso.vence, hecho: Boolean(p.solicitudAcceso), p, ref: dia(p.acceso.vence), titulo: '',
      cuerpo: `${nombre(p)} · ${p.despacho}. Fecha que trajo el correo del despacho: ${diaMes(p.acceso.vence)}. Pide uno nuevo desde LitiGO.`,
    });
  }
  for (const t of (b.tareas as any[]).filter((t) => t.vence)) {
    const p = proceso.get(t.procesoId);
    if (p) fechas.push({ tipo: 'tarea', fecha: t.vence, hecho: t.estado !== 'pendiente' && t.estado !== 'en_curso', p, ref: t.id, titulo: `: ${t.titulo}`, cuerpo: `${nombre(p)} · ${p.despacho}. Es la fecha que tú le pusiste.` });
  }
  for (const h of hitosDeHoy(hoy, fechas)) {
    const v = h.vencimiento;
    out.push({
      // Una sola vez por proceso + tipo + hito. La fecha va en la clave: si la audiencia se reprograma, se avisa de nuevo.
      clave: `hito:${v.p.id}:${v.tipo}:${v.ref}:${h.hito}:${dia(v.fecha)}`, prioridad: PRIORIDAD_HITO[h.hito],
      titulo: `${h.texto}${v.titulo}`, cuerpo: v.cuerpo,
    });
  }

  // 5. Decisiones nuevas del despacho (no dirigidas a ti, esas ya salieron arriba): van juntas en el siguiente aviso.
  for (const n of (b.novedades as any[]).filter((n) => !n.paraTi && !n.leida && !n.archivada && n.tipo !== 'Expediente compartido' && esDecision(n.titulo))) {
    const p = proceso.get(n.procesoId);
    if (!p) continue;
    out.push({ clave: `dec:${n.id}`, prioridad: 3, grupo: 'decisiones', titulo: `Decisión nueva: ${n.titulo}`, cuerpo: `${diaMes(n.fecha)} · ${nombre(p)} · ${p.despacho}` });
  }
  return out.sort((a, b) => a.prioridad - b.prioridad);
}

interface Suscripcion { endpoint: string; p256dh: string; auth: string }
export interface Push { title: string; body: string; tag: string; url: string }
export type Enviar = (usuarioId: string, cuerpo: Push) => Promise<number>;

async function enviar(usuarioId: string, cuerpo: Push): Promise<number> {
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
  return avisarNuevos(usuarioId, avisosUrgentes(usuarioId), { marcarSolo });
}

/**
 * Deduplicación persistente (tabla avisos_push): cada clave se avisa una sola vez por usuario, aunque la corrida
 * se repita tres veces al día. Separada del envío real para poder probarla con un `enviar` de mentira.
 */
export async function avisarNuevos(usuarioId: string, avisos: Aviso[], { marcarSolo = false, enviarCon = enviar as Enviar } = {}): Promise<number> {
  const ya = new Set((db.prepare('SELECT clave FROM avisos_push WHERE usuario_id = ?').all(usuarioId) as { clave: string }[]).map((x) => x.clave));
  const nuevos = avisos.filter((a) => !ya.has(a.clave)).sort((a, b) => a.prioridad - b.prioridad);
  const marcar = db.prepare('INSERT OR IGNORE INTO avisos_push (usuario_id, clave, enviado) VALUES (?,?,?)');
  if (marcarSolo) {
    for (const a of nuevos) marcar.run(usuarioId, a.clave, ahora());
    return 0;
  }
  const sueltos = nuevos.filter((a) => !a.grupo);
  const decisiones = nuevos.filter((a) => a.grupo === 'decisiones');
  let enviados = 0;
  for (const a of sueltos.slice(0, MAX_SUELTOS)) enviados += await enviarCon(usuarioId, { title: a.titulo, body: a.cuerpo, tag: a.clave, url: '/bandeja' });
  const resto = sueltos.length - MAX_SUELTOS;
  if (resto > 0) enviados += await enviarCon(usuarioId, { title: `Y ${resto} ${resto === 1 ? 'aviso urgente más' : 'avisos urgentes más'}`, body: 'Ábrelos en el resumen de LitiGO.', tag: 'resumen', url: '/bandeja' });
  // Las decisiones nuevas van juntas, en un solo aviso del resumen de esta corrida.
  if (decisiones.length === 1) enviados += await enviarCon(usuarioId, { title: decisiones[0].titulo, body: decisiones[0].cuerpo, tag: decisiones[0].clave, url: '/bandeja' });
  else if (decisiones.length > 1) enviados += await enviarCon(usuarioId, { title: `${decisiones.length} decisiones nuevas en tus procesos`, body: 'Revísalas en el resumen de LitiGO, con el enlace a la fuente oficial.', tag: 'decisiones', url: '/bandeja' });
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
