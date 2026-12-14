// Cada decisión con el estado que la notificó y con el PDF de la providencia. Reglas puras, sin red ni base de datos.
// Idea tomada de VIGILO (MIT): la decisión se une a su "Fijación estado", que es la siguiente actuación de fijación del
// mismo proceso en el orden de registro (no por fecha: un auto del 6 de agosto puede salir en el estado del 10).
// Solo metadatos: fecha, número del estado y enlaces oficiales. El nombre del archivo solo sirve para ubicarlo.

import { claveActuacion, fechaIso } from './bandeja.js';
import { diasEntre, sumarDias } from './fechas.js';
import { esEstadoPublicado, menciona, type Publicacion } from './publicaciones.js';

export interface ActuacionEnlazable {
  idExterno: string;
  orden: number; // mayor = registrada después
  fecha: string; // YYYY-MM-DD
  tipo: string;
  urlFuente: string | null;
  documentos?: string[]; // enlaces oficiales de la CPNU (DocumentosActuacion)
  terminoRegistrado?: { inicio: string | null; fin: string | null } | null;
}

export interface EstadoNotificacion {
  fecha: string; // fecha del estado, no la de publicación
  numero?: string;
  enlace: string;
  /** Uso interno: el estado se encontró en Publicaciones Procesales (no solo la fijación de la CPNU). No va a la API. */
  publicado?: boolean;
}
export interface Providencia { fecha: string; enlace: string; fuente: 'publicaciones' | 'cpnu' }
export interface EnlaceProvidencia { estado?: EstadoNotificacion; providencia?: Providencia }

// Publicaciones Procesales cubre desde esta fecha; lo anterior está en su consulta histórica.
export const INICIO_PUBLICACIONES = '2024-05-14';
// Días alrededor de la fecha del estado en que pudo publicarse: la fecha de publicación puede diferir de la del estado.
const DIAS_ANTES = 1;
const DIAS_DESPUES = 5;
// Si la CPNU no trae la fijación propia de una decisión, la siguiente puede ser de meses después: no es la suya.
// Ante la duda no se une (un estado equivocado es peor que ninguno).
export const MAX_DIAS_HASTA_ESTADO = 30;

const plano = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
// "Auto inadmite  Auto no avoca", "Sentencia", "Fallo". "A Secretaría" o "Al despacho" no son decisiones.
export const esDecision = (tipo: string) => /^(auto|sentencia|fallo)\b/.test(plano(tipo));
// La CPNU escribe "Fijacion Estado" sin tilde; también "Fijación de estados".
export const esFijacionEstado = (tipo: string) => /^fijacion (de )?estados?\b/.test(plano(tipo));

/** La primera fijación registrada después de la decisión. Varias decisiones antes de una fijación salen en ese mismo estado. */
export function fijacionDe<A extends ActuacionEnlazable>(decision: A, actuaciones: A[]): A | null {
  return actuaciones
    .filter((a) => a.orden > decision.orden && esFijacionEstado(a.tipo))
    .sort((a, b) => a.orden - b.orden)[0] ?? null;
}

/** El "inicia término" que registró el despacho en la fijación; si falta, la fecha de la actuación. */
export const fechaDelEstado = (f: ActuacionEnlazable) => (f.terminoRegistrado?.inicio ?? f.fecha).slice(0, 10);

export interface OpcionesEnlace {
  radicado: string;
  /** Búsqueda oficial de Publicaciones para el despacho alrededor de una fecha: el estado sin encontrar se enlaza ahí. */
  enlaceBusqueda?: (fechaEstado: string) => string;
}

/**
 * Une una decisión con su estado y su providencia.
 * `publicaciones` son las ya leídas en la corrida para el despacho; `null` si Publicaciones no respondió o no aplica:
 * entonces todo sale de la CPNU, sin más peticiones.
 */
export function enlazarProvidencia(
  decision: ActuacionEnlazable,
  actuaciones: ActuacionEnlazable[],
  publicaciones: Publicacion[] | null,
  opciones: OpcionesEnlace,
): EnlaceProvidencia {
  if (!esDecision(decision.tipo)) return {};
  const deLaCpnu: Providencia | undefined = decision.documentos?.length
    ? { fecha: decision.fecha, enlace: decision.documentos[0], fuente: 'cpnu' }
    : undefined;
  const fijacion = fijacionDe(decision, actuaciones);
  if (!fijacion) return deLaCpnu ? { providencia: deLaCpnu } : {};

  const fecha = fechaDelEstado(fijacion);
  if (fecha < decision.fecha || diasEntre(decision.fecha, fecha) > MAX_DIAS_HASTA_ESTADO) return deLaCpnu ? { providencia: deLaCpnu } : {};
  const candidatos = estadosDeLaFecha(publicaciones ?? [], fecha, opciones.radicado);
  const delProceso = candidatos.flatMap((e) => e.docs.filter((d) => menciona(d.refs, opciones.radicado)).map((d) => ({ e, d })));
  // Si hay varios archivos del proceso, el que tenga el mismo tipo de actuación; si no se sabe cuál es, ninguno.
  const mismoTipo = delProceso.filter((x) => claveActuacion(x.d.titulo) === claveActuacion(decision.tipo));
  const elegido = delProceso.length === 1 ? delProceso[0] : mismoTipo.length === 1 ? mismoTipo[0] : undefined;
  const estado = elegido?.e ?? delProceso[0]?.e ?? (candidatos.length === 1 ? candidatos[0] : undefined);

  const salida: EnlaceProvidencia = {};
  if (estado) {
    salida.estado = { fecha: estado.fechaEstado ?? fecha, ...(estado.numero && { numero: estado.numero }), enlace: estado.url, publicado: true };
  } else {
    // El estado no apareció entre lo leído: la fijación de la CPNU dice la fecha; el enlace lleva a la búsqueda oficial.
    const enlace = (fecha >= INICIO_PUBLICACIONES && opciones.enlaceBusqueda?.(fecha)) || fijacion.urlFuente;
    if (enlace) salida.estado = { fecha, enlace };
  }
  const providencia: Providencia | undefined = elegido ? { fecha: decision.fecha, enlace: elegido.d.url, fuente: 'publicaciones' } : deLaCpnu;
  if (providencia) salida.providencia = providencia;
  return salida;
}

// Los estados publicados con esa fecha. Si el portal no dice la fecha del estado, vale la de publicación igual, o una
// cercana si el estado trae un archivo del proceso. Un mismo estado puede salir dos veces con distinto id.
function estadosDeLaFecha(publicaciones: Publicacion[], fecha: string, radicado: string): Publicacion[] {
  const vistos = new Set<string>();
  return publicaciones.filter((p) => {
    if (!(p.esEstado ?? esEstadoPublicado(p.tipo))) return false;
    const coincide = p.fechaEstado
      ? p.fechaEstado === fecha
      : p.fecha === fecha || (p.fecha >= sumarDias(fecha, -DIAS_ANTES) && p.fecha <= sumarDias(fecha, DIAS_DESPUES) && p.docs.some((d) => menciona(d.refs, radicado)));
    if (!coincide) return false;
    const clave = p.numero ? `${p.numero}|${p.fechaEstado ?? p.fecha}` : p.id;
    return vistos.has(clave) ? false : (vistos.add(clave), true);
  });
}

/** Lo ya guardado no se pierde si en esta corrida Publicaciones falló: manda lo encontrado en Publicaciones. */
export function combinarEnlaces(anterior: EnlaceProvidencia | null, nuevo: EnlaceProvidencia): EnlaceProvidencia {
  const estado = nuevo.estado?.publicado ? nuevo.estado : anterior?.estado?.publicado ? anterior.estado : nuevo.estado ?? anterior?.estado;
  const providencia = nuevo.providencia?.fuente === 'publicaciones' ? nuevo.providencia
    : anterior?.providencia?.fuente === 'publicaciones' ? anterior.providencia : nuevo.providencia ?? anterior?.providencia;
  return { ...(estado && { estado }), ...(providencia && { providencia }) };
}

/** Lo que va a la API: solo fecha (ISO con zona, como las demás), número y enlace. */
export function enlaceParaApi(e: EnlaceProvidencia) {
  return {
    ...(e.estado && { estadoNotificacion: { fecha: fechaIso(e.estado.fecha), ...(e.estado.numero && { numero: e.estado.numero }), enlace: e.estado.enlace } }),
    ...(e.providencia && { providencia: { fecha: fechaIso(e.providencia.fecha), enlace: e.providencia.enlace, fuente: e.providencia.fuente } }),
  };
}
