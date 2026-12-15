import { config } from '../config.js';
import { db, registrar } from '../db/index.js';
import { IaNoDisponible, MENSAJE_IA_NO_DISPONIBLE, modeloIa, type ModeloJson } from '../connectors/claude.js';
import {
  AVISO_ASISTENTE, ESQUEMA, INSTRUCCIONES, MAX_PREGUNTA, MAX_TURNOS, ProcesoReservado,
  filtrarRespuesta, frasesConocidas, materialDelCaso, pedidoPregunta,
  type Cita, type DatosCaso, type SalidaModelo, type Turno,
} from '../domain/asistente.js';
import { esReservado } from '../domain/bandeja.js';
import { hoyBogota } from '../domain/fechas.js';
import { sinNombres } from '../domain/privacidad.js';
import { accesos, agenda, cobertura, eventos, solicitudes } from './consultas.js';
import { filaAProceso } from './procesos.js';

// Asistente del caso (POST /api/procesos/:radicado/preguntar). La pregunta y la respuesta viven solo en memoria:
// no se guardan ni se imprimen. En la bitácora quedan solo conteos.

// Demo pública: cada pregunta cuesta, y cualquiera con el enlace puede crear una cuenta. Se cuenta en la bitácora
// (desde la medianoche de Bogotá, 05:00 UTC). Fuera de la demo no hay tope.
function agotoPreguntasDemo(usuarioId: string): boolean {
  const max = config.ia.maxPreguntasDemo;
  if (!config.jurado.activo || max <= 0) return false;
  const n = (db.prepare("SELECT COUNT(*) AS n FROM bitacora WHERE usuario_id = ? AND accion = 'asistente' AND fecha >= ?")
    .get(usuarioId, `${hoyBogota()}T05:00:00.000Z`) as { n: number }).n;
  return n >= max;
}

/** Error con el código HTTP que debe responder la API. */
export class ErrorAsistente extends Error {
  constructor(readonly codigo: 400 | 403 | 404 | 429 | 503, mensaje: string) { super(mensaje); this.name = 'ErrorAsistente'; }
}

export interface RespuestaAsistente {
  parrafos: { texto: string; citas: Cita[] }[];
  fueraDeAlcance: boolean;
  sinDatos: boolean;
  descartados: number;
  aviso: string;
}

// Lo que el navegador manda como conversación anterior: solo se aceptan turnos con la forma esperada.
function leerHistorial(historial: unknown): Turno[] {
  if (!Array.isArray(historial)) return [];
  return historial
    .filter((t): t is Turno => !!t && typeof t === 'object' && typeof (t as any).pregunta === 'string' && typeof (t as any).respuesta === 'string')
    .slice(-MAX_TURNOS)
    .map((t) => ({ pregunta: sinNombres(t.pregunta.slice(0, MAX_PREGUNTA)), respuesta: sinNombres(t.respuesta.slice(0, 4_000)) }));
}

/** Lo guardado de un proceso del usuario, listo para el dominio. null si no es suyo. */
function datosDelCaso(usuarioId: string, radicado: string): DatosCaso | null {
  const f = db.prepare('SELECT * FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, radicado) as any;
  if (!f) return null;
  const p = filaAProceso(f);
  return {
    proceso: { radicado: p.radicado, despacho: p.despacho, ciudad: f.ciudad ?? null, jurisdiccion: p.jurisdiccion, clase: p.clase, reservado: p.reservado },
    eventos: eventos(usuarioId, { radicado }),
    audiencias: agenda(usuarioId, 365, radicado),
    accesos: accesos(usuarioId, radicado),
    memoriales: solicitudes(usuarioId, radicado),
    cobertura: cobertura(usuarioId).filter((c) => c.radicado === radicado),
  };
}

export async function preguntar(
  usuarioId: string, radicado: string, pregunta: unknown, historial: unknown, modelo: ModeloJson = modeloIa,
): Promise<RespuestaAsistente> {
  const datos = datosDelCaso(usuarioId, radicado);
  if (!datos) throw new ErrorAsistente(404, 'No está en sus procesos');
  if (esReservado(datos.proceso)) throw new ErrorAsistente(403, new ProcesoReservado().message);
  const texto = typeof pregunta === 'string' ? pregunta.trim() : '';
  if (!texto) throw new ErrorAsistente(400, 'Escriba una pregunta');
  if (texto.length > MAX_PREGUNTA) throw new ErrorAsistente(400, `La pregunta puede tener hasta ${MAX_PREGUNTA} caracteres`);
  const turnos = leerHistorial(historial);
  if (agotoPreguntasDemo(usuarioId)) {
    throw new ErrorAsistente(429, `En la demo el asistente responde hasta ${config.ia.maxPreguntasDemo} preguntas al día por cuenta. Vuelve mañana.`);
  }

  const { texto: material, citables } = materialDelCaso(datos);
  let salida: SalidaModelo;
  try {
    salida = await modelo.json<SalidaModelo>({
      instrucciones: INSTRUCCIONES,
      contenido: pedidoPregunta(material, sinNombres(texto), turnos, hoyBogota()),
      esquema: ESQUEMA as unknown as Record<string, unknown>,
      esfuerzo: 'medium',
    });
  } catch (e) {
    registrar(usuarioId, 'asistente', { radicado, resultado: 'ia_no_disponible' });
    if (e instanceof IaNoDisponible) throw new ErrorAsistente(503, MENSAJE_IA_NO_DISPONIBLE);
    throw e;
  }
  const r = filtrarRespuesta(salida, citables.keys(), frasesConocidas(datos));
  registrar(usuarioId, 'asistente', {
    radicado, turnos: turnos.length, parrafos: r.parrafos.length, descartados: r.descartados,
    fueraDeAlcance: r.fueraDeAlcance, sinDatos: r.sinDatos,
  });
  return {
    ...r,
    parrafos: r.parrafos.map((p) => ({ texto: p.texto, citas: p.citas.map((id) => citables.get(id)!) })),
    aviso: AVISO_ASISTENTE,
  };
}
