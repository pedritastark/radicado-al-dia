import { db } from '../db/index.js';
import { fechaIso } from '../domain/bandeja.js';
import { decisionesDesdeFecha, decisionesPorMemorial, type ActuacionRegistrada, type DecisionPosterior } from '../domain/memoriales.js';

export interface MemorialUbicable {
  radicado: string;
  /** Actuación de la que salió (memoriales de SAMAI): se ubica por consecutivo. */
  idOrigen: string | null;
  /** Primera fecha conocida del memorial (radicación o recibo): respaldo si no hay actuación. */
  desde: string | null;
}

// Decisiones registradas después de cada memorial, leídas de las actuaciones ya guardadas (solo tipo, fecha y enlace).
// undefined = no hay con qué ubicar el memorial; [] = se buscó y no hay decisiones después.
// Quien llama ya dejó fuera los procesos con reserva.
export function decisionesPosteriores(usuarioId: string, memoriales: MemorialUbicable[]): (DecisionPosterior[] | undefined)[] {
  const radicados = [...new Set(memoriales.map((m) => m.radicado))];
  const actuaciones = new Map<string, ActuacionRegistrada[]>(radicados.map((r) => [r, []]));
  if (radicados.length) {
    // El correo y Publicaciones no son actuaciones del proceso: no entran.
    const filas = db.prepare(`SELECT radicado, fuente, id_externo, titulo, fecha, url_fuente, documentos, consecutivo, instancia FROM eventos
        WHERE usuario_id = ? AND fuente IN ('cpnu', 'samai', 'mock_ce') AND radicado IN (${radicados.map(() => '?').join(',')})`)
      .all(usuarioId, ...radicados) as any[];
    for (const f of filas) {
      const docs = f.documentos ? (JSON.parse(f.documentos) as string[]) : [];
      actuaciones.get(f.radicado)!.push({
        id: f.id_externo, instancia: `${f.fuente}|${f.instancia ?? ''}`, consecutivo: f.consecutivo ?? null,
        fecha: f.fecha, tipo: f.titulo, enlace: docs[0] ?? f.url_fuente ?? null,
      });
    }
  }
  const porConsecutivo = new Map(radicados.map((r) => [r, decisionesPorMemorial(actuaciones.get(r)!)]));
  // Sin actuación de origen, el siguiente memorial es el siguiente de los que tampoco la tienen (por fecha).
  const sueltos = (r: string) => memoriales.filter((m) => m.radicado === r && !m.idOrigen && m.desde).map((m) => m.desde!).sort();

  return memoriales.map((m) => {
    const exacto = m.idOrigen ? porConsecutivo.get(m.radicado)!.get(m.idOrigen) : undefined;
    const lista = exacto
      ?? (m.desde ? decisionesDesdeFecha(m.desde, sueltos(m.radicado).find((f) => f > m.desde!) ?? null, actuaciones.get(m.radicado)!) : undefined);
    return lista?.map((d) => ({ ...d, fecha: fechaIso(d.fecha) }));
  });
}
