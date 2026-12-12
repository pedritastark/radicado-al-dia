import { config } from '../config.js';
import { despachoPorCorreo } from '../connectors/croma/apoyo.js';

export interface Verificacion {
  dominio: string;
  oficial: boolean;            // dominio en la lista oficial de la Rama
  enDirectorio: boolean | null; // null = no se consultó (modo fixtures o Croma no disponible)
  despacho: string | null;
  codigoDespacho: string | null;
}

export async function verificarRemitente(remitente: string): Promise<Verificacion> {
  const dominio = remitente.split('@')[1] ?? '';
  const oficial = config.correo.dominiosOficiales.some((d) => dominio === d || dominio.endsWith('.' + d));
  const base: Verificacion = { dominio, oficial, enDirectorio: null, despacho: null, codigoDespacho: null };
  if (!oficial) return base;
  if (remitente === config.correo.remitenteSiugj) return { ...base, enDirectorio: true };
  if (config.modoDatos === 'fixtures') return base;
  try {
    const d = await despachoPorCorreo(remitente);
    return { ...base, enDirectorio: Boolean(d), despacho: d?.despacho ?? null, codigoDespacho: d?.codigoDespacho ?? null };
  } catch {
    return base;
  }
}
