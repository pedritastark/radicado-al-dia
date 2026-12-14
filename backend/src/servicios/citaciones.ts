import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { IaNoDisponible, iaDisponible, modeloClaude, type ModeloJson } from '../connectors/claude.js';
import { esPdfOficial, fuenteDe, textoDeProvidencia, type LeerProvidencia } from '../connectors/providencia.js';
import { claveActuacion, esReservado } from '../domain/bandeja.js';
import { ESQUEMA, INSTRUCCIONES, contenido, fechaHora, fijaAudiencia, titulo, validar, type Modalidad } from '../domain/citaciones.js';
import type { EnlaceProvidencia } from '../domain/enlace-providencia.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';

// Audiencias citadas en los autos: el agente lee la providencia oficial y PROPONE; la abogada decide qué entra a su
// agenda. Idea tomada de VIGILO (MIT), servicios/citaciones.py.
//
// Se leen los autos recientes que fijan, aplazan o reprograman una audiencia y tienen providencia publicada, una vez
// cada uno. Del auto no se guarda nada: solo lo que pasa `validar` (tipo, fecha, hora, modalidad y enlace) y, en
// `lecturas_ia`, que ya se leyó. Los procesos con reserva no pasan por la IA.

// Un auto más viejo ya fijó una audiencia que, casi siempre, pasó
export const VENTANA_DIAS = 60;
// Autos por corrida: lo que no alcance queda para la siguiente
export const TOPE_POR_CORRIDA = 10;
// Un auto cuya providencia no se pudo leer se vuelve a intentar al día siguiente, no en cada corrida
const HORAS_REINTENTO = 24;
// Si el modelo falla dos veces seguidas, no está disponible: no se insiste en esta corrida
const FALLOS_MODELO_SEGUIDOS = 2;

export interface ResultadoLectura { leidos: number; propuestas: number; fallos: number; pendientes: number }

interface Opciones { leer?: LeerProvidencia; hoy?: string; tope?: number }

interface AutoPendiente { id: string; radicado: string; fecha: string; providencia: string; clave: string }

/** La providencia oficial de una decisión: la que se unió a ella; si no hay, su enlace solo si es un PDF oficial. */
export function providenciaDe(e: { enlace_notificacion: string | null; url_fuente: string | null }): string | null {
  let enlace: EnlaceProvidencia | null = null;
  try { enlace = e.enlace_notificacion ? JSON.parse(e.enlace_notificacion) : null; } catch { enlace = null; }
  const p = enlace?.providencia?.enlace;
  if (p && fuenteDe(p)) return p;
  return esPdfOficial(e.url_fuente) ? e.url_fuente : null;
}

const claveDe = (e: { radicado: string; fecha: string; titulo: string }) => `${e.radicado}|${e.fecha.slice(0, 10)}|${claveActuacion(e.titulo)}`;

/** Autos que fijan audiencia, con providencia, sin reserva y sin leer (una misma actuación en dos fuentes cuenta una vez). */
function autosPendientes(usuarioId: string, hoy: string): AutoPendiente[] {
  const filas = db.prepare(`SELECT e.id, e.radicado, e.fecha, e.titulo, e.url_fuente, e.enlace_notificacion, p.despacho, p.reservado
      FROM eventos e JOIN procesos p ON p.usuario_id = e.usuario_id AND p.radicado = e.radicado AND p.confirmado = 1
      WHERE e.usuario_id = ? AND substr(e.fecha, 1, 10) >= ? ORDER BY e.fecha DESC, e.id`)
    .all(usuarioId, sumarDias(hoy, -VENTANA_DIAS)) as any[];
  const candidatos = filas.filter((f) => fijaAudiencia(f.titulo) && !esReservado({ radicado: f.radicado, despacho: f.despacho, reservado: Boolean(f.reservado) }));
  if (!candidatos.length) return [];

  const lecturas = new Map((db.prepare("SELECT origen_id, resultado, creado FROM lecturas_ia WHERE usuario_id = ? AND origen = 'auto'")
    .all(usuarioId) as { origen_id: string; resultado: string; creado: string }[]).map((l) => [l.origen_id, l]));
  const reintento = new Date(Date.now() - HORAS_REINTENTO * 3_600_000).toISOString();
  // Una actuación ya leída en cualquiera de sus fuentes no se vuelve a leer; un fallo, solo pasado un día.
  const yaLeidas = new Set<string>();
  for (const f of candidatos) {
    const l = lecturas.get(f.id);
    if (l && (l.resultado !== 'fallo' || l.creado > reintento)) yaLeidas.add(claveDe(f));
  }
  const vistas = new Set<string>();
  const salida: AutoPendiente[] = [];
  for (const f of candidatos) {
    const clave = claveDe(f);
    const providencia = providenciaDe(f);
    if (!providencia || yaLeidas.has(clave) || vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push({ id: f.id, radicado: f.radicado, fecha: String(f.fecha).slice(0, 10), providencia, clave });
  }
  return salida;
}

function anotarLectura(usuarioId: string, eventoId: string, resultado: 'ok' | 'sin_citaciones' | 'fallo') {
  db.prepare(`INSERT INTO lecturas_ia (usuario_id, origen, origen_id, resultado, creado) VALUES (?, 'auto', ?, ?, ?)
    ON CONFLICT (usuario_id, origen, origen_id) DO UPDATE SET resultado = excluded.resultado, creado = excluded.creado`)
    .run(usuarioId, eventoId, resultado, ahora());
}

const enCurso = new Set<string>();

/**
 * Lee hasta `tope` autos pendientes del usuario y guarda las audiencias que proponen. Una lectura que falla se marca
 * 'fallo' y se sigue con las demás. Con el modelo real y sin clave, no se intenta nada.
 */
export async function leerAutosPendientes(usuarioId: string, modelo: ModeloJson = modeloClaude, opciones: Opciones = {}): Promise<ResultadoLectura> {
  const res: ResultadoLectura = { leidos: 0, propuestas: 0, fallos: 0, pendientes: 0 };
  if ((modelo === modeloClaude && !iaDisponible()) || enCurso.has(usuarioId)) return res;
  enCurso.add(usuarioId);
  try {
    const hoy = opciones.hoy ?? hoyBogota();
    const leer = opciones.leer ?? textoDeProvidencia;
    const pendientes = autosPendientes(usuarioId, hoy);
    const lote = pendientes.slice(0, opciones.tope ?? TOPE_POR_CORRIDA);
    const guardar = db.prepare(`INSERT OR IGNORE INTO propuestas_audiencia (id, usuario_id, radicado, origen, origen_id, tipo, fecha_hora,
      modalidad, enlace, fuente_url, estado, creado) VALUES (?, ?, ?, 'auto', ?, ?, ?, ?, ?, ?, 'propuesta', ?)`);
    let fallosModelo = 0;
    for (const auto of lote) {
      // El texto del auto vive solo aquí, en memoria
      let texto: string;
      try {
        texto = await leer(auto.providencia);
      } catch (e) {
        console.error(`Lectura de auto: la providencia no se pudo descargar (${(e as Error).message})`);
        anotarLectura(usuarioId, auto.id, 'fallo');
        res.fallos++;
        continue;
      }
      if (!texto) { anotarLectura(usuarioId, auto.id, 'fallo'); res.fallos++; continue; } // escaneado: sin texto
      let crudo: unknown;
      try {
        crudo = await modelo.json({ instrucciones: INSTRUCCIONES, contenido: contenido(texto, auto.fecha), esquema: ESQUEMA, esfuerzo: 'low' });
        fallosModelo = 0;
      } catch (e) {
        console.error(`Lectura de auto: ${e instanceof IaNoDisponible ? e.message : 'el modelo falló'}`);
        anotarLectura(usuarioId, auto.id, 'fallo');
        res.fallos++;
        if (++fallosModelo >= FALLOS_MODELO_SEGUIDOS) break;
        continue;
      }
      const citas = validar(crudo, texto, auto.fecha, hoy);
      db.transaction(() => {
        for (const c of citas) {
          guardar.run(nuevoId(), usuarioId, auto.radicado, auto.id, c.tipo, fechaHora(c), c.modalidad, c.enlace, auto.providencia, ahora());
        }
        anotarLectura(usuarioId, auto.id, citas.length ? 'ok' : 'sin_citaciones');
      })();
      res.leidos++;
      res.propuestas += citas.length;
    }
    res.pendientes = pendientes.length - res.leidos - res.fallos;
    // Bitácora: solo conteos
    if (lote.length) registrar(usuarioId, 'lectura_autos_ia', { leidos: res.leidos, propuestas: res.propuestas, fallos: res.fallos });
    return res;
  } finally {
    enCurso.delete(usuarioId);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Lo que ve y decide la abogada

export const AVISO_IA = 'Leído con IA: verifica la fecha en el auto antes de confiar en ella.';

export interface PropuestaB {
  id: string;
  procesoId: string;
  /** La novedad (decisión) de donde salió, para mostrarla en su detalle. */
  novedadId: string | null;
  origen: 'auto' | 'correo';
  tipo: string;
  titulo: string;
  fecha: string; // AAAA-MM-DD
  hora: string | null; // HH:MM; null = el auto no la dice o no se pudo comprobar
  modalidad: Modalidad;
  enlace: string | null;
  fuenteUrl: string | null;
  creado: string;
}

const ORDEN_FUENTES = ['cpnu', 'samai', 'mock_ce', 'publicaciones', 'correo', 'siugj'];

/** Propuestas pendientes del usuario: futuras, de sus procesos sin reserva y que no estén ya en su agenda ese día. */
export function propuestasDe(usuarioId: string, hoy = hoyBogota()): PropuestaB[] {
  const filas = db.prepare(`SELECT t.*, p.despacho AS p_despacho, p.reservado AS p_reservado FROM propuestas_audiencia t
      JOIN procesos p ON p.usuario_id = t.usuario_id AND p.radicado = t.radicado AND p.confirmado = 1
      WHERE t.usuario_id = ? AND t.estado = 'propuesta' AND substr(t.fecha_hora, 1, 10) >= ?
      AND NOT EXISTS (SELECT 1 FROM audiencias a WHERE a.usuario_id = t.usuario_id AND a.radicado = t.radicado
        AND substr(a.fecha_hora, 1, 10) = substr(t.fecha_hora, 1, 10))
      ORDER BY t.fecha_hora`).all(usuarioId, hoy) as any[];
  const eventos = db.prepare('SELECT id, radicado, fecha, titulo, fuente FROM eventos WHERE usuario_id = ? AND radicado = ?');
  return filas
    .filter((f) => !esReservado({ radicado: f.radicado, despacho: f.p_despacho, reservado: Boolean(f.p_reservado) }))
    .map((f) => ({
      id: f.id, procesoId: f.radicado, novedadId: f.origen === 'auto' ? novedadDe(eventos, usuarioId, f.radicado, f.origen_id) : null,
      origen: f.origen, tipo: f.tipo, titulo: titulo(f.tipo), fecha: String(f.fecha_hora).slice(0, 10),
      hora: f.fecha_hora.length > 10 ? String(f.fecha_hora).slice(11, 16) : null,
      modalidad: f.modalidad, enlace: f.enlace ?? null, fuenteUrl: f.fuente_url ?? null, creado: f.creado,
    }));
}

// En la bandeja, una misma actuación en varias fuentes es una sola novedad, con el id de la fuente que la registra.
function novedadDe(consulta: any, usuarioId: string, radicado: string, eventoId: string): string | null {
  const todos = consulta.all(usuarioId, radicado) as { id: string; radicado: string; fecha: string; titulo: string; fuente: string }[];
  const origen = todos.find((e) => e.id === eventoId);
  if (!origen) return null;
  const clave = claveDe(origen);
  const pos = (f: string) => { const i = ORDEN_FUENTES.indexOf(f); return i < 0 ? 99 : i; };
  return todos.filter((e) => claveDe(e) === clave).sort((a, b) => pos(a.fuente) - pos(b.fuente))[0]?.id ?? eventoId;
}

export type ResultadoDecision = { ok: true; audienciaId?: string } | { ok: false; codigo: 400 | 404 | 409; error: string };

function propuestaDelUsuario(usuarioId: string, id: string) {
  const f = db.prepare(`SELECT t.*, p.despacho AS p_despacho, p.reservado AS p_reservado FROM propuestas_audiencia t
      JOIN procesos p ON p.usuario_id = t.usuario_id AND p.radicado = t.radicado WHERE t.id = ? AND t.usuario_id = ?`).get(id, usuarioId) as any;
  if (!f || esReservado({ radicado: f.radicado, despacho: f.p_despacho, reservado: Boolean(f.p_reservado) })) return null;
  return f;
}

/**
 * La abogada acepta la propuesta: entra a su agenda como las que anota ella misma (fuente 'manual'). Si el auto no
 * daba la hora (o no se pudo comprobar), la escribe ella.
 */
export function aceptarPropuesta(usuarioId: string, id: string, horaDada?: string | null, hoy = hoyBogota()): ResultadoDecision {
  const f = propuestaDelUsuario(usuarioId, id);
  if (!f) return { ok: false, codigo: 404, error: 'No está en sus propuestas' };
  if (f.estado !== 'propuesta') return { ok: false, codigo: 409, error: f.estado === 'aceptada' ? 'Ya está en la agenda' : 'La propuesta fue descartada' };
  const fecha = String(f.fecha_hora).slice(0, 10);
  if (fecha < hoy) return { ok: false, codigo: 400, error: 'La fecha ya pasó' };
  const hora = f.fecha_hora.length > 10 ? String(f.fecha_hora).slice(11, 16) : (horaDada ?? '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { ok: false, codigo: 400, error: 'Escriba la hora: el auto no la dice o no se pudo comprobar' };
  const modalidad = f.modalidad as Modalidad;
  const enlace = modalidad === 'virtual' || modalidad === 'mixta' ? f.enlace ?? null : null;
  const lugar = modalidad === 'presencial' ? 'Presencial' : modalidad === 'mixta' ? 'Mixta (presencial y virtual)' : null;
  const audienciaId = nuevoId();
  db.transaction(() => {
    db.prepare(`INSERT OR IGNORE INTO audiencias (id, usuario_id, radicado, fecha_hora, tipo, enlace, lugar, fuente, id_externo) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(audienciaId, usuarioId, f.radicado, `${fecha}T${hora}:00-05:00`, titulo(f.tipo), enlace, lugar, 'manual', `propuesta-${f.id}`);
    db.prepare("UPDATE propuestas_audiencia SET estado = 'aceptada' WHERE id = ? AND usuario_id = ?").run(f.id, usuarioId);
  })();
  registrar(usuarioId, 'propuesta_aceptada', { id: f.id, radicado: f.radicado });
  return { ok: true, audienciaId };
}

export function descartarPropuesta(usuarioId: string, id: string): ResultadoDecision {
  const f = propuestaDelUsuario(usuarioId, id);
  if (!f) return { ok: false, codigo: 404, error: 'No está en sus propuestas' };
  if (f.estado === 'aceptada') return { ok: false, codigo: 409, error: 'Ya está en la agenda' };
  db.prepare("UPDATE propuestas_audiencia SET estado = 'descartada' WHERE id = ? AND usuario_id = ?").run(f.id, usuarioId);
  registrar(usuarioId, 'propuesta_descartada', { id: f.id, radicado: f.radicado });
  return { ok: true };
}
