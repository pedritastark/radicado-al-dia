import { categoriaActuacion } from './clasificar.js';
import { diasEntre, hoyBogota } from './fechas.js';

// En qué va un proceso, con lo que la Rama ya publicó: su última decisión y si el expediente está al despacho.
// No deduce etapas procesales (las fuentes no las publican y cada clase de proceso tiene las suyas): solo nombra
// actuaciones oficiales con su fecha. Idea tomada de VIGILO (MIT). Puro: sin base de datos ni red.

export interface ActuacionHito {
  nombre: string;      // tipo de actuación tal como lo registró la fuente
  fecha: string;       // YYYY-MM-DD
  enlace?: string;     // fuente oficial o documento de la actuación
  instancia?: string;  // sin instancia: no se sabe, y una decisión así cierra el "al despacho" de cualquier instancia
  orden?: number;      // desempate el mismo día, solo entre actuaciones de una misma fuente (mayor = posterior)
}

export interface Hito {
  ultimaDecision?: { nombre: string; fecha: string; enlace?: string };
  alDespacho?: { desde: string; dias: number };
}

// b es posterior a a. El mismo día, sin orden que lo aclare, se toma como posterior: ante la duda,
// una decisión de ese día cierra el "al despacho" (no se afirma que el expediente sigue con el juez).
const posterior = (b: ActuacionHito, a: ActuacionHito) =>
  b.fecha > a.fecha || (b.fecha === a.fecha && (a.orden === undefined || b.orden === undefined || b.orden > a.orden));

const mismaInstancia = (a: ActuacionHito, b: ActuacionHito) =>
  a.instancia === undefined || b.instancia === undefined || a.instancia === b.instancia;

// Más reciente primero; el mismo día, mayor orden primero; si no, conserva el orden recibido.
const recientesPrimero = (acts: ActuacionHito[]) =>
  acts.map((a, i) => ({ a, i }))
    .sort((x, y) => y.a.fecha.localeCompare(x.a.fecha) || (y.a.orden ?? 0) - (x.a.orden ?? 0) || x.i - y.i)
    .map((x) => x.a);

/**
 * Última decisión (auto, sentencia o fallo) de cualquier instancia, y si el expediente está al despacho:
 * la última actuación "Al despacho" o "Memorial al despacho" sin una decisión posterior en la misma instancia.
 * `dias` son días calendario desde esa fecha hasta hoy (hora de Bogotá). Es un conteo informativo, NO un
 * cálculo de términos: no descuenta días hábiles ni vacancias y no dice si algo venció.
 * Las actuaciones pueden llegar en cualquier orden. Sin decisiones ni "al despacho" devuelve {}.
 */
export function hitosProceso(actuaciones: ActuacionHito[], hoy = hoyBogota()): Hito {
  const acts = recientesPrimero(actuaciones.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.fecha)));
  const decisiones = acts.filter((a) => categoriaActuacion(a.nombre) === 'decision');
  const hito: Hito = {};

  const d = decisiones[0];
  if (d) hito.ultimaDecision = { nombre: d.nombre, fecha: d.fecha, ...(d.enlace && { enlace: d.enlace }) };

  const pendiente = acts.find((a) => categoriaActuacion(a.nombre) === 'al_despacho'
    && !decisiones.some((x) => mismaInstancia(x, a) && posterior(x, a)));
  if (pendiente) hito.alDespacho = { desde: pendiente.fecha, dias: Math.max(0, diasEntre(pendiente.fecha, hoy)) };

  return hito;
}
