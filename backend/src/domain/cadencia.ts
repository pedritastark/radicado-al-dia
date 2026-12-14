import { diaBogota, diasEntre, sumarDias } from './fechas.js';

// Cadencia de los recordatorios: en qué días se avisa de una fecha que YA EXISTE en la app (la audiencia de la
// citación, el vencimiento que trae el correo del enlace, la fecha que el abogado le puso a su tarea).
// NO es un cálculo de términos judiciales: no cuenta días hábiles de un plazo procesal ni dice cuándo vence nada.
// Solo decide qué días recordar una fecha conocida, para que el aviso llegue con tiempo y sin repetirse.
// Idea tomada de VIGILO (MIT): pocos avisos por fecha (tres o cuatro), no uno diario.

export type TipoVencimiento = 'audiencia' | 'tarea' | 'enlace';
export type Hito = 'faltan7' | 'faltan3' | 'anterior' | 'hoy' | 'vencido';

export interface Vencimiento {
  tipo: TipoVencimiento;
  fecha: string; // YYYY-MM-DD o ISO con hora; se lee en hora de Bogotá
  hecho?: boolean; // la tarea se cumplió o el abogado ya pidió otro enlace: no se recuerda más
}

export interface HitoDeHoy<V extends Vencimiento = Vencimiento> {
  vencimiento: V;
  hito: Hito;
  dias: number; // días calendario de hoy a la fecha; negativo si ya pasó
  texto: string; // "Audiencia en 3 días", "El enlace vence mañana"
}

// Días antes en que se avisa, además del día hábil anterior y del mismo día.
const ANTES: Record<TipoVencimiento, readonly number[]> = { audiencia: [7, 3], tarea: [3], enlace: [7, 3] };
// Lo que ya pasó se recuerda una sola vez si queda algo por hacer (marcar la tarea, pedir otro enlace).
// Una audiencia que ya pasó, no.
const RECORDAR_VENCIDO: Record<TipoVencimiento, boolean> = { audiencia: false, tarea: true, enlace: true };
// Del más urgente al menos urgente: si dos hitos caen el mismo día, se avisa solo el más urgente.
const URGENCIA: Hito[] = ['vencido', 'hoy', 'anterior', 'faltan3', 'faltan7'];

// Solo sábados y domingos. backend/src/domain/fechas.ts no tiene calendario de festivos todavía; cuando lo tenga,
// se suma aquí. Esto solo mueve el día del recordatorio, no cuenta plazos.
export const esHabil = (dia: string) => {
  const d = new Date(`${dia}T12:00:00Z`).getUTCDay();
  return d !== 0 && d !== 6;
};
export function habilSiguiente(dia: string): string {
  let d = sumarDias(dia, 1);
  while (!esHabil(d)) d = sumarDias(d, 1);
  return d;
}
export function habilAnterior(dia: string): string {
  let d = sumarDias(dia, -1);
  while (!esHabil(d)) d = sumarDias(d, -1);
  return d;
}
/** El mismo día si es hábil; si cae en fin de semana, el siguiente día hábil. */
export const alHabil = (dia: string) => (esHabil(dia) ? dia : habilSiguiente(dia));

/** Qué día (siempre hábil) toca cada hito de un vencimiento. Un hito que se cruza con uno más urgente se omite. */
export function calendarioHitos(tipo: TipoVencimiento, fecha: string): { hito: Hito; dia: string }[] {
  const f = diaBogota(fecha);
  const todos: { hito: Hito; dia: string }[] = ANTES[tipo].map((n) => ({ hito: `faltan${n}` as Hito, dia: alHabil(sumarDias(f, -n)) }));
  todos.push({ hito: 'anterior', dia: habilAnterior(f) });
  // Si la fecha cae en fin de semana, el aviso del día hábil anterior ya la cubrió.
  if (esHabil(f)) todos.push({ hito: 'hoy', dia: f });
  if (RECORDAR_VENCIDO[tipo]) todos.push({ hito: 'vencido', dia: habilSiguiente(f) });
  // Del más urgente hacia atrás: un hito que el corrimiento al día hábil dejó el mismo día o después de otro más
  // urgente no se avisa (el sábado "faltan 3 días" pasa al lunes, que ya es "el día hábil anterior").
  const out: { hito: Hito; dia: string }[] = [];
  for (const h of [...todos].sort((a, b) => URGENCIA.indexOf(a.hito) - URGENCIA.indexOf(b.hito))) {
    if (out.every((o) => h.dia < o.dia)) out.push(h);
  }
  return out.reverse();
}

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Rótulo corto de la fecha, relativo a hoy. Describe la fecha registrada; no dice qué hacer. */
export function textoHito(tipo: TipoVencimiento, hoy: string, fecha: string): string {
  const f = diaBogota(fecha);
  const dias = diasEntre(hoy, f);
  const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'mañana'
    : dias > 1 && dias < 7 && habilAnterior(f) === hoy ? `el ${DIAS_SEMANA[new Date(`${f}T12:00:00Z`).getUTCDay()]}`
    : `en ${dias} días`;
  if (tipo === 'enlace') return dias < 0 ? 'El enlace venció' : `El enlace vence ${cuando}`;
  if (tipo === 'tarea') return dias < 0 ? 'Tarea vencida' : cuando.startsWith('en ') ? `Tarea ${cuando}` : `Tarea para ${cuando}`;
  return dias < 0 ? 'Audiencia pasada' : `Audiencia ${cuando}`;
}

/**
 * Qué hitos tocan hoy. Los avisos salen en días hábiles: un sábado o un domingo no devuelve nada, y lo que habría
 * tocado ese fin de semana sale el lunes. Lo hecho no se recuerda. Función pura: sin reloj, sin base de datos.
 */
export function hitosDeHoy<V extends Vencimiento>(hoy: string, lista: readonly V[]): HitoDeHoy<V>[] {
  if (!esHabil(hoy)) return [];
  const out: HitoDeHoy<V>[] = [];
  for (const v of lista) {
    if (v.hecho) continue;
    const h = calendarioHitos(v.tipo, v.fecha).find((x) => x.dia === hoy);
    if (h) out.push({ vencimiento: v, hito: h.hito, dias: diasEntre(hoy, diaBogota(v.fecha)), texto: textoHito(v.tipo, hoy, v.fecha) });
  }
  return out;
}
