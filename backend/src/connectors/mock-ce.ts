import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';

// API simulada del Consejo de Estado que entregan los organizadores.
// Su formato real aún no se conoce: todo pasa por adaptar(), que es lo único que habrá que editar.
export interface DatosMockCe {
  procesos: { radicado: string; despacho?: string; clase?: string }[];
  actuaciones: { radicado: string; id: string; fecha: string; tipo: string; anotacion?: string; url?: string }[];
  solicitudes: { radicado: string; id: string; numero?: string; etapa: string; fechas: Record<string, string> }[];
  audiencias: { radicado: string; id: string; fechaHora: string; tipo?: string; enlace?: string }[];
}

function adaptar(crudo: any): DatosMockCe {
  // TODO: ajustar cuando llegue la documentación de la API mock.
  return {
    procesos: crudo.procesos ?? [],
    actuaciones: crudo.actuaciones ?? crudo.eventos ?? [],
    solicitudes: crudo.solicitudes ?? [],
    audiencias: crudo.audiencias ?? [],
  };
}

// null = no está configurada, así que no se consulta. Si falla, lanza un error: nunca devuelve "vacío".
export async function leerMockCe(correoAbogado: string): Promise<DatosMockCe | null> {
  if (config.modoDatos === 'fixtures') {
    const f = join(config.carpetaFixtures, 'mock-ce', 'datos.json');
    const crudo = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};
    return adaptar(crudo.correo === correoAbogado ? crudo : {});
  }
  // En modo vivo nunca se mezclan datos inventados con procesos reales.
  if (!config.mockCe.baseUrl) return null;
  const url = new URL('/procesos', config.mockCe.baseUrl);
  url.searchParams.set('correo', correoAbogado);
  const r = await fetch(url, { signal: AbortSignal.timeout(config.mockCe.esperaMaximaMs) });
  if (!r.ok) throw new Error(`API mock CE: ${r.status}`);
  return adaptar(await r.json());
}
