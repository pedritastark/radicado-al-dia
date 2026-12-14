import type { EtapaSolicitud } from './tipos.js';
import { categorizar } from './clasificar.js';

export interface ActuacionMin {
  idExterno: string;
  fecha: string;
  tipo: string;
  anotacion: string | null;
  orden: number;
}

export interface MemorialDerivado {
  numero: string | null;
  etapa: EtapaSolicitud;
  fechas: Partial<Record<EtapaSolicitud, string>>;
  idOrigen: string;
  inferida?: boolean;
}

// Arma las etapas de los memoriales a partir de las actuaciones de SAMAI:
// "RECIBE MEMORIALES ONLINE" (radicada, con número de la ventanilla), "RECIBE MEMORIALES POR CORREO" (recibida),
// "MEMORIALES AL DESPACHO" (en revisión: incorporado y en manos del juez) y una providencia posterior
// ("tramitada", inferida: se muestra como "providencia posterior", sin afirmar que resolvió el memorial).
// La providencia solo cuenta si su fecha no es anterior a la del memorial: SAMAI a veces la registra después.
export function derivarMemoriales(acts: ActuacionMin[]): MemorialDerivado[] {
  const orden = [...acts].sort((a, b) => a.orden - b.orden);
  const lista: MemorialDerivado[] = [];
  const folios = new Map<MemorialDerivado, string>(); // para saber cuál memorial pasó al despacho; no se guarda
  for (const a of orden) {
    const t = a.tipo.toUpperCase();
    const f = a.anotacion?.match(/(\d+)\s*folios/i)?.[1];
    if (/RECIBE MEMORIALES ONLINE/.test(t)) {
      const num = a.anotacion?.match(/solicitud No\.?\s*(\d+)/i)?.[1] ?? null;
      lista.push({ numero: num, etapa: 'radicada', fechas: { radicada: a.fecha }, idOrigen: a.idExterno });
    } else if (/RECIBE MEMORIAL/.test(t)) {
      const m: MemorialDerivado = { numero: null, etapa: 'recibida', fechas: { recibida: a.fecha }, idOrigen: a.idExterno };
      lista.push(m);
      if (f) folios.set(m, f);
    } else if (/MEMORIAL(ES)? AL DESPACHO/.test(t)) {
      const abiertos = lista.filter((m) => m.etapa === 'radicada' || m.etapa === 'recibida');
      const abierto = (f && abiertos.find((m) => folios.get(m) === f)) || abiertos[0];
      if (abierto) { abierto.etapa = 'en_revision'; abierto.fechas.en_revision = a.fecha; }
    } else if (/SENTENCIA|\bAUTO\b|FALLO/.test(t)) {
      for (const m of lista) if (m.etapa === 'en_revision' && a.fecha >= m.fechas.en_revision!) { m.etapa = 'tramitada'; m.fechas.tramitada = a.fecha; m.inferida = true; }
    }
  }
  return lista;
}

// --- Decisiones que vinieron después de cada memorial ---
// Idea tomada de VIGILO (MIT): "después" es por orden de registro (el consecutivo de la actuación: consActuacion en la
// CPNU, sequence en SAMAI), no por fecha, porque un memorial puede registrarse hasta 33 días después de presentado.
// A un memorial le tocan las decisiones registradas después de él en la misma instancia, hasta el siguiente memorial.
// Es informativo: no afirma que la decisión respondió el memorial.

export interface ActuacionRegistrada {
  id: string;
  /** Dónde corre el consecutivo: cada instancia (o registro de la fuente) tiene el suyo. */
  instancia: string | null;
  consecutivo: number | null;
  fecha: string; // YYYY-MM-DD
  tipo: string; // tipo de actuación; nunca la anotación
  enlace?: string | null;
}

export interface DecisionPosterior {
  nombre: string;
  fecha: string;
  enlace?: string;
}

export const MAX_DECISIONES = 3;

// Se usa la clasificación de clasificar.ts. "MEMORIALES AL DESPACHO" (o "Al despacho memorial") pasa al juez un
// memorial ya recibido: no abre uno nuevo, así que no corta la lista del anterior.
const esDecision = (tipo: string) => categorizar(tipo) === 'providencia';
const esMemorialNuevo = (tipo: string) => categorizar(tipo) === 'memorial' && !/^\s*(memoriale?s?\s+)?al despacho\b/i.test(tipo);

const decision = (a: ActuacionRegistrada): DecisionPosterior => ({ nombre: a.tipo, fecha: a.fecha, ...(a.enlace && { enlace: a.enlace }) });

// Para cada memorial (por id de actuación), sus decisiones posteriores, de la más cercana a la más lejana.
// Si a una instancia le falta el consecutivo en alguna actuación (datos guardados antes de tenerlo), se ordena por
// fecha: es el mejor orden disponible y puede fallar con memoriales registrados tarde.
export function decisionesPorMemorial(acts: ActuacionRegistrada[], max = MAX_DECISIONES): Map<string, DecisionPosterior[]> {
  const porInstancia = new Map<string, ActuacionRegistrada[]>();
  for (const a of acts) {
    const k = a.instancia ?? '';
    if (!porInstancia.has(k)) porInstancia.set(k, []);
    porInstancia.get(k)!.push(a);
  }
  const salida = new Map<string, DecisionPosterior[]>();
  for (const lista of porInstancia.values()) {
    const conConsecutivo = lista.every((a) => a.consecutivo !== null && Number.isFinite(a.consecutivo));
    const ordenada = [...lista].sort(conConsecutivo
      ? (a, b) => a.consecutivo! - b.consecutivo!
      : (a, b) => a.fecha.localeCompare(b.fecha) || (a.consecutivo ?? 0) - (b.consecutivo ?? 0));
    let actual: DecisionPosterior[] | null = null;
    for (const a of ordenada) {
      if (esMemorialNuevo(a.tipo)) salida.set(a.id, (actual = []));
      else if (actual && actual.length < max && esDecision(a.tipo)) actual.push(decision(a));
    }
  }
  return salida;
}

// Memoriales que no salen de una actuación (acuse por correo, API del Consejo de Estado, registrados a mano): no hay
// consecutivo con qué compararlos, así que se usa su fecha de radicación. Las decisiones del proceso con fecha igual o
// posterior, y anteriores a la radicación del siguiente memorial (hasta = null si no hay otro).
export function decisionesDesdeFecha(desde: string, hasta: string | null, acts: ActuacionRegistrada[], max = MAX_DECISIONES): DecisionPosterior[] {
  const vistas = new Set<string>();
  return acts
    .filter((a) => esDecision(a.tipo) && a.fecha >= desde && (!hasta || a.fecha < hasta))
    // El mismo día, primero lo que trae consecutivo (CPNU, SAMAI): es el registro oficial.
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || Number(a.consecutivo === null) - Number(b.consecutivo === null)
      || (a.consecutivo ?? 0) - (b.consecutivo ?? 0))
    .filter((a) => {
      // La misma decisión puede llegar de dos fuentes (CPNU y la API del Consejo de Estado): se muestra una vez.
      const clave = `${a.fecha}|${a.tipo.toUpperCase().replace(/\s+/g, ' ').trim()}`;
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    })
    .slice(0, max)
    .map(decision);
}
