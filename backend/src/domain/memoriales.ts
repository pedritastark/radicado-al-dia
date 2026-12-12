import type { EtapaSolicitud } from './tipos.js';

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
