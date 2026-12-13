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
