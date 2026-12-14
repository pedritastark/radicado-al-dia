import { randomBytes } from 'node:crypto';
import { createTransport, type Transporter } from 'nodemailer';
import { config } from '../config.js';
import { db, registrar } from '../db/index.js';
import { FUENTES } from '../domain/bandeja.js';
import { esHabil, habilAnterior } from '../domain/cadencia.js';
import { diaBogota, hoyBogota, sumarDias } from '../domain/fechas.js';
import { armarResumenCorreo, type DatosResumenCorreo, type FechaCorreo, type NovedadCorreo } from '../domain/resumen-correo.js';
import type { Fuente } from '../domain/tipos.js';
import { avisosUrgentes } from './avisos.js';
import { bandeja } from './bandeja.js';
import { capacidades } from './capacidades.js';
import { cobertura, ultimaCorrida, ultimaTerminada } from './consultas.js';

// Resumen diario por correo. Solo a quien lo active y solo a su propio correo (usuarios.correo): nunca a otra
// dirección, ni a despachos ni a terceros. Lleva metadatos (tipo, radicado, despacho, fechas, enlaces oficiales);
// el armado está en domain/resumen-correo.ts. En la bitácora quedan solo conteos, nunca el contenido.
// En modo jurado no se envía nada.

let transporteFijo: Transporter | null = null;
let transporteSmtp: Transporter | null = null;
/** Para las pruebas: un transporte de nodemailer simulado (jsonTransport o streamTransport). null vuelve al SMTP. */
export function usarTransporte(t: Transporter | null) { transporteFijo = t; }
function transporte(): Transporter | null {
  if (transporteFijo) return transporteFijo;
  if (!config.correoDiario.smtpUrl) return null;
  return (transporteSmtp ??= createTransport(config.correoDiario.smtpUrl));
}

/** El servidor puede enviar: hay SMTP y remitente, y no está en modo jurado. */
export const correoDiarioDisponible = () => capacidades().correoDiario && !config.jurado.activo;

export const MINUTOS_ENTRE_PRUEBAS = 10;
const DIAS_ADELANTE = 7;

// ---------- Preferencias ----------

function filaPreferencias(usuarioId: string): { resumen_diario: number; baja_token: string; ultimo_resumen: string | null } {
  const token = randomBytes(24).toString('hex');
  db.prepare('INSERT INTO preferencias (usuario_id, resumen_diario, baja_token) VALUES (?, 0, ?) ON CONFLICT (usuario_id) DO NOTHING').run(usuarioId, token);
  // Filas anteriores sin token: se les da uno.
  db.prepare('UPDATE preferencias SET baja_token = ? WHERE usuario_id = ? AND baja_token IS NULL').run(token, usuarioId);
  return db.prepare('SELECT resumen_diario, baja_token, ultimo_resumen FROM preferencias WHERE usuario_id = ?').get(usuarioId) as any;
}

export function preferencias(usuarioId: string) {
  const f = db.prepare('SELECT resumen_diario FROM preferencias WHERE usuario_id = ?').get(usuarioId) as { resumen_diario: number } | undefined;
  return { resumenDiario: f?.resumen_diario === 1, disponible: correoDiarioDisponible() };
}

export function cambiarResumenDiario(usuarioId: string, activo: boolean) {
  filaPreferencias(usuarioId);
  db.prepare('UPDATE preferencias SET resumen_diario = ? WHERE usuario_id = ?').run(activo ? 1 : 0, usuarioId);
  registrar(usuarioId, 'resumen_correo_preferencia', { activo });
  return preferencias(usuarioId);
}

/** Baja desde el enlace del correo, sin sesión. Devuelve false si el token no es de nadie. */
export function darDeBaja(token: string): boolean {
  if (!/^[a-f0-9]{48}$/.test(token)) return false;
  const f = db.prepare('SELECT usuario_id FROM preferencias WHERE baja_token = ?').get(token) as { usuario_id: string } | undefined;
  if (!f) return false;
  db.prepare('UPDATE preferencias SET resumen_diario = 0 WHERE usuario_id = ?').run(f.usuario_id);
  registrar(f.usuario_id, 'resumen_correo_baja');
  return true;
}

/** Minutos que faltan para poder pedir otra prueba (0 = ya puede). Cuenta cada intento, haya salido o no. */
export function esperaPrueba(usuarioId: string, ahoraMs = Date.now()): number {
  const f = db.prepare("SELECT fecha FROM bitacora WHERE usuario_id = ? AND accion = 'resumen_correo_prueba' ORDER BY id DESC LIMIT 1").get(usuarioId) as { fecha: string } | undefined;
  if (!f) return 0;
  const faltan = MINUTOS_ENTRE_PRUEBAS * 60_000 - (ahoraMs - Date.parse(f.fecha));
  return faltan > 0 ? Math.ceil(faltan / 60_000) : 0;
}

// ---------- Datos del resumen (de los servicios que ya arman la bandeja, los avisos y la cobertura) ----------

const inicioDiaBogota = (dia: string) => new Date(`${dia}T00:00:00-05:00`).toISOString();

export function datosResumen(usuarioId: string, hoy: string, urlBaja: string): DatosResumenCorreo {
  const b = bandeja(usuarioId);
  const desde = habilAnterior(hoy);
  const proceso = new Map(b.procesos.map((p) => [p.id, p]));

  // Novedades sin revisar con fecha oficial desde el día hábil anterior, o que se detectaron desde entonces
  // (una actuación registrada tarde en la fuente también es nueva para el abogado).
  const detectadas = new Set((db.prepare('SELECT id FROM eventos WHERE usuario_id = ? AND creado >= ?')
    .all(usuarioId, inicioDiaBogota(desde)) as { id: string }[]).map((x) => x.id));
  const sinRevisar = b.novedades.filter((n) => !n.leida && !n.archivada);
  const novedades: NovedadCorreo[] = sinRevisar
    .filter((n) => proceso.has(n.procesoId) && (diaBogota(n.fecha) >= desde || detectadas.has(n.id)))
    .sort((x, y) => y.fecha.localeCompare(x.fecha))
    .map((n) => {
      const p = proceso.get(n.procesoId)!;
      return { reservado: p.reserva, tipo: n.titulo, radicado: p.radicado, despacho: p.despacho, fecha: n.fecha, url: n.url || null, fuente: n.fuente };
    });

  // Fechas de los próximos 7 días: audiencias, enlaces de expediente por vencer (o vencidos hace poco, sin pedir
  // otro) y tareas pendientes con fecha (también las vencidas: siguen sin marcar).
  const hasta = sumarDias(hoy, DIAS_ADELANTE);
  const fechas: FechaCorreo[] = [];
  const base = (procesoId: string) => {
    const p = proceso.get(procesoId)!;
    return { reservado: p.reserva, radicado: p.radicado, despacho: p.despacho };
  };
  for (const a of b.audiencias) {
    const d = diaBogota(a.fecha);
    if (proceso.has(a.procesoId) && d >= hoy && d <= hasta) fechas.push({ ...base(a.procesoId), tipo: 'audiencia', fecha: a.fecha, detalle: a.tipo });
  }
  for (const p of b.procesos) {
    const vence = p.acceso.vence;
    if (!vence || p.solicitudAcceso) continue;
    const d = diaBogota(vence);
    if (d >= sumarDias(hoy, -DIAS_ADELANTE) && d <= hasta) fechas.push({ ...base(p.id), tipo: 'enlace', fecha: d });
  }
  for (const t of b.tareas) {
    if (!t.vence || !proceso.has(t.procesoId) || (t.estado !== 'pendiente' && t.estado !== 'en_curso')) continue;
    if (diaBogota(t.vence) <= hasta) fechas.push({ ...base(t.procesoId), tipo: 'tarea', fecha: t.vence });
  }

  // Estado de la última revisión completa: qué fuentes no respondieron ese día y qué procesos quedaron sin revisar.
  const ultima = ultimaTerminada(usuarioId);
  const noRevisadas: { fuente: string; procesos: number }[] = [];
  let procesosSinRevisar = 0;
  if (ultima) {
    const filas = cobertura(usuarioId, diaBogota(ultima.fin));
    const porFuente = new Map<string, Set<string>>();
    for (const f of filas.filter((x) => (x.estado === 'fallo' || x.estado === 'pend') && proceso.has(x.radicado))) {
      const nombre = FUENTES[f.fuente as Fuente] ?? f.fuente;
      porFuente.set(nombre, (porFuente.get(nombre) ?? new Set()).add(f.radicado));
    }
    for (const [fuente, rads] of porFuente) noRevisadas.push({ fuente, procesos: rads.size });
    const conFila = new Set(filas.map((f) => f.radicado));
    procesosSinRevisar = b.procesos.filter((p) => !conFila.has(p.id)).length;
  }

  return {
    hoy, desde,
    conteos: { sinRevisar: sinRevisar.length, urgentes: avisosUrgentes(usuarioId, hoy).length },
    novedades, fechas,
    revision: {
      enCurso: (ultimaCorrida(usuarioId) as any)?.estado === 'corriendo',
      ultima: ultima?.fin ?? null, noRevisadas, procesosSinRevisar,
    },
    urlApp: `${config.oauth.urlBase}/bandeja`,
    urlBaja,
  };
}

// ---------- Envío ----------

export interface ResultadoEnvio { novedades: number; audiencias: number; enlaces: number; tareas: number; reservados: number }

/**
 * Arma y envía el resumen de un usuario. El destinatario sale siempre de usuarios.correo: esta función no recibe
 * direcciones. No marca ultimo_resumen (eso lo hace enviarResumenes); la prueba tampoco.
 */
export async function enviarResumen(usuarioId: string, { hoy = hoyBogota(), prueba = false } = {}): Promise<ResultadoEnvio> {
  const t = transporte();
  if (prueba) registrar(usuarioId, 'resumen_correo_prueba');
  if (config.jurado.activo || !t || !config.correoDiario.remitente) throw new Error('El resumen por correo no está configurado en este servidor.');
  const u = db.prepare('SELECT correo FROM usuarios WHERE id = ?').get(usuarioId) as { correo: string } | undefined;
  if (!u?.correo || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(u.correo)) throw new Error('El usuario no tiene un correo válido.');
  const { baja_token } = filaPreferencias(usuarioId);
  const urlBaja = `${config.oauth.urlBase}/api/baja/${baja_token}`;
  const r = armarResumenCorreo(datosResumen(usuarioId, hoy, urlBaja));
  await t.sendMail({
    from: config.correoDiario.remitente,
    to: u.correo,
    subject: prueba ? `[Prueba] ${r.asunto}` : r.asunto,
    text: r.texto,
    html: r.html,
    list: { unsubscribe: urlBaja },
  });
  registrar(usuarioId, 'resumen_correo', { ...r.conteos, ...(prueba && { prueba: true }) });
  return r.conteos;
}

// Si hay una revisión corriendo, se espera a que termine para que el correo diga lo que encontró.
async function esperarRevision(usuarioId: string, maxMs: number) {
  const fin = Date.now() + maxMs;
  while (Date.now() < fin && (ultimaCorrida(usuarioId) as any)?.estado === 'corriendo') {
    await new Promise((r) => setTimeout(r, Math.min(15_000, fin - Date.now())));
  }
}

/**
 * Envía el resumen del día a quienes lo activaron: uno por usuario y día (preferencias.ultimo_resumen).
 * El error de un usuario no detiene a los demás. Si la revisión de la mañana no ha corrido, el correo lo dice.
 */
export async function enviarResumenes(hoy = hoyBogota(), { esperaMaxMs = 20 * 60_000 } = {}) {
  const res = { enviados: 0, fallidos: 0, omitido: null as string | null };
  if (config.jurado.activo) return { ...res, omitido: 'modo jurado' };
  if (!transporte() || !config.correoDiario.remitente) return { ...res, omitido: 'sin SMTP' };
  if (!esHabil(hoy)) return { ...res, omitido: 'no es día hábil' };
  const usuarios = db.prepare(`SELECT usuario_id AS id, ultimo_resumen FROM preferencias
    WHERE resumen_diario = 1 AND (ultimo_resumen IS NULL OR ultimo_resumen < ?)`).all(hoy) as { id: string; ultimo_resumen: string | null }[];
  for (const u of usuarios) {
    // Se aparta el día antes de enviar: dos corridas a la vez no mandan dos correos.
    const tomado = db.prepare('UPDATE preferencias SET ultimo_resumen = ? WHERE usuario_id = ? AND resumen_diario = 1 AND (ultimo_resumen IS NULL OR ultimo_resumen < ?)')
      .run(hoy, u.id, hoy).changes === 1;
    if (!tomado) continue;
    try {
      if (esperaMaxMs > 0) await esperarRevision(u.id, esperaMaxMs);
      await enviarResumen(u.id, { hoy });
      res.enviados++;
    } catch (e: any) {
      // Se devuelve el día para que un reintento pueda enviarlo. Al registro va solo el código: el mensaje del
      // servidor de correo puede traer la dirección.
      db.prepare('UPDATE preferencias SET ultimo_resumen = ? WHERE usuario_id = ? AND ultimo_resumen = ?').run(u.ultimo_resumen, u.id, hoy);
      registrar(u.id, 'resumen_correo_fallo', { codigo: e?.code ?? e?.responseCode ?? 'error' });
      console.error(`Resumen por correo de ${u.id} falló:`, e?.code ?? e?.responseCode ?? 'error');
      res.fallidos++;
    }
  }
  return res;
}
