import { diasHasta, type Audiencia, type Proceso } from "./data";

const dia = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00-05:00` : iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

export interface RiesgoAudiencia {
  audiencia: Audiencia;
  /** vence: el acceso vence antes de la audiencia · vencido: ya venció · sin_acceso: nunca llegó. */
  motivo: "vence" | "vencido" | "sin_acceso";
  vence?: string;
}

/**
 * ¿Podrá el abogado abrir el expediente el día de su próxima audiencia? Si el acceso vence antes, ya venció
 * o nunca llegó, hay que pedirlo con tiempo. Solo compara fechas: no dice qué hacer en la audiencia.
 */
export function riesgoAudiencia(p: Proceso, audiencias: Audiencia[], dentroDeDias = 30): RiesgoAudiencia | null {
  const proxima = audiencias
    .filter((a) => a.procesoId === p.id && diasHasta(a.fecha) >= 0 && diasHasta(a.fecha) <= dentroDeDias)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  if (!proxima) return null;
  const { estado, vence } = p.acceso;
  if (estado === "sin_acceso") return { audiencia: proxima, motivo: "sin_acceso" };
  if (estado === "vencido") return { audiencia: proxima, motivo: "vencido", vence };
  if (vence && dia(vence) < dia(proxima.fecha)) return { audiencia: proxima, motivo: "vence", vence };
  return null;
}

// ---------- Cadencia de recordatorios ----------
// Misma regla que backend/src/domain/cadencia.ts (la que decide los avisos push), para que la lista de Urgente use
// los mismos rótulos. Recuerda fechas que YA EXISTEN (la de la citación, el vencimiento que trajo el correo del
// enlace, la que el abogado le puso a su tarea). NO calcula términos judiciales. Idea tomada de VIGILO (MIT).

export type TipoVencimiento = "audiencia" | "tarea" | "enlace";
export type Hito = "faltan7" | "faltan3" | "anterior" | "hoy" | "vencido";

const ANTES: Record<TipoVencimiento, readonly number[]> = { audiencia: [7, 3], tarea: [3], enlace: [7, 3] };
const RECORDAR_VENCIDO: Record<TipoVencimiento, boolean> = { audiencia: false, tarea: true, enlace: true };
const URGENCIA: Hito[] = ["vencido", "hoy", "anterior", "faltan3", "faltan7"];
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const semana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const sumar = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const entre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000);
// Solo sábados y domingos: aún no hay calendario de festivos. Mueve el día del recordatorio, no cuenta plazos.
const esHabil = (d: string) => semana(d) !== 0 && semana(d) !== 6;
const habilSiguiente = (d: string) => { let x = sumar(d, 1); while (!esHabil(x)) x = sumar(x, 1); return x; };
const habilAnterior = (d: string) => { let x = sumar(d, -1); while (!esHabil(x)) x = sumar(x, -1); return x; };
const hoyBogota = () => dia(new Date().toISOString());

/** Qué día hábil toca cada hito. Lo que caería en fin de semana pasa al siguiente día hábil. */
function calendarioHitos(tipo: TipoVencimiento, fecha: string) {
  const f = dia(fecha);
  const todos = ANTES[tipo].map((n) => ({ hito: `faltan${n}` as Hito, dia: esHabil(sumar(f, -n)) ? sumar(f, -n) : habilSiguiente(sumar(f, -n)) }));
  todos.push({ hito: "anterior", dia: habilAnterior(f) });
  if (esHabil(f)) todos.push({ hito: "hoy", dia: f });
  if (RECORDAR_VENCIDO[tipo]) todos.push({ hito: "vencido", dia: habilSiguiente(f) });
  const out: typeof todos = [];
  for (const h of [...todos].sort((a, b) => URGENCIA.indexOf(a.hito) - URGENCIA.indexOf(b.hito))) if (out.every((o) => h.dia < o.dia)) out.push(h);
  return out.reverse();
}

/** "Audiencia en 3 días", "El enlace vence mañana", "Tarea vencida". Describe la fecha registrada; no dice qué hacer. */
export function textoHito(tipo: TipoVencimiento, fecha: string, hoy = hoyBogota()): string {
  const f = dia(fecha);
  const dias = entre(hoy, f);
  const cuando = dias === 0 ? "hoy" : dias === 1 ? "mañana" : dias > 1 && dias < 7 && habilAnterior(f) === hoy ? `el ${DIAS_SEMANA[semana(f)]}` : `en ${dias} días`;
  if (tipo === "enlace") return dias < 0 ? "El enlace venció" : `El enlace vence ${cuando}`;
  if (tipo === "tarea") return dias < 0 ? "Tarea vencida" : cuando.startsWith("en ") ? `Tarea ${cuando}` : `Tarea para ${cuando}`;
  return dias < 0 ? "Audiencia pasada" : `Audiencia ${cuando}`;
}

/**
 * El último hito ya alcanzado de una fecha, o null si aún no toca recordarla (o es una audiencia que ya pasó).
 * Así la lista de Urgente muestra lo mismo que ya se avisó por push, con el mismo rótulo.
 */
export function hitoVigente(tipo: TipoVencimiento, fecha: string, hoy = hoyBogota()): { hito: Hito; texto: string } | null {
  if (tipo === "audiencia" && dia(fecha) < hoy) return null;
  const alcanzados = calendarioHitos(tipo, fecha).filter((h) => h.dia <= hoy);
  const h = alcanzados.at(-1);
  return h ? { hito: h.hito, texto: textoHito(tipo, fecha, hoy) } : null;
}

export const NOTA_HITO = "Recordatorio de una fecha registrada (citación, correo del despacho o tu tarea). LitiGO no calcula términos.";
