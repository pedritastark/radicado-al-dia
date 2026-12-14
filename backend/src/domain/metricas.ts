import { diasEntre, sumarDias } from './fechas.js';

// Cálculos de la tarjeta "Fuentes y despachos". Estadística descriptiva de los procesos del usuario:
// no es un pronóstico ni una medición oficial de los despachos, y no calcula términos.
// Idea tomada de VIGILO (MIT): días entre una decisión y su fijación en estado, por despacho.

// Con menos pares la cifra se muestra, pero rotulada como muestra pequeña.
export const MUESTRA_MINIMA = 5;
// Una decisión cuya siguiente fijación llega después de esto no se toma como par: lo más probable es que la
// fuente no registrara su fijación y la siguiente sea de otra decisión.
export const MAX_DIAS_PAR = 30;

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export const promedio = (valores: number[]): number | null => (valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null);

// Minúsculas, sin tildes y un solo espacio: la CPNU escribe "Fijacion Estado", "PUBLICACIÓN ESTADO", "Auto  inadmite".
const plano = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Autos y sentencias. "Agréguese a autos" o "Al despacho" no son decisiones.
export const esDecision = (titulo: string) => /^(auto|sentencia|fallo)\b/.test(plano(titulo));
export const esFijacionEstado = (titulo: string) => /^(fijacion|publicacion) (de )?(en )?estados?\b/.test(plano(titulo));

export interface ActuacionPar {
  radicado: string;
  fuente: string;
  titulo: string;
  fecha: string; // YYYY-MM-DD, fecha oficial de la actuación
  inicioTermino: string | null; // "inicia término" que registró el despacho, si lo hay
}

// La fecha del estado es el "inicia término" de la fijación: en la CPNU la fijación lleva la fecha del auto
// y su fecha inicial es el día en que se publicó el estado (como en VIGILO).
const fechaDelEstado = (f: ActuacionPar) => f.inicioTermino ?? f.fecha;

/**
 * Días entre cada decisión y la primera fijación en estado de su mismo proceso y fuente con fecha igual o posterior.
 * Varias decisiones antes de una misma fijación quedan todas notificadas en ese estado.
 * Se descartan los pares negativos o de más de MAX_DIAS_PAR días.
 */
export function diasHastaEstado(actuaciones: ActuacionPar[]): { radicado: string; dias: number }[] {
  const grupos = new Map<string, ActuacionPar[]>();
  for (const a of actuaciones) {
    const k = `${a.radicado}|${a.fuente}`;
    grupos.set(k, [...(grupos.get(k) ?? []), a]);
  }
  const pares: { radicado: string; dias: number }[] = [];
  for (const lista of grupos.values()) {
    const fijaciones = lista.filter((a) => esFijacionEstado(a.titulo)).sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const d of lista.filter((a) => esDecision(a.titulo))) {
      const f = fijaciones.find((x) => x.fecha >= d.fecha);
      if (!f) continue;
      const dias = diasEntre(d.fecha, fechaDelEstado(f));
      if (dias >= 0 && dias <= MAX_DIAS_PAR) pares.push({ radicado: d.radicado, dias });
    }
  }
  return pares;
}

// Una ventana de días contada hacia atrás desde hoy, incluido hoy.
export function diasDeVentana(hoy: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => sumarDias(hoy, i - n + 1));
}
