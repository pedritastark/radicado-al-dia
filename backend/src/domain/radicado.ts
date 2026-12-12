import type { Jurisdiccion } from './tipos.js';

// Radicado de 23 dígitos:
// municipio(5) corporación(2) especialidad(2) despacho(3) año(4) consecutivo(5) instancia(2)
export interface InfoRadicado {
  radicado: string;
  municipio: string;
  corporacion: string;
  especialidad: string;
  despacho: string;
  codigoDespacho: string; // 12 primeros dígitos
  anio: number;
  consecutivo: string;
  instancia: string;
}

export const limpiar = (r: string) => r.replace(/\D/g, '');

export function parsear(r: string): InfoRadicado | null {
  const d = limpiar(r);
  if (d.length !== 23) return null;
  return {
    radicado: d,
    municipio: d.slice(0, 5),
    corporacion: d.slice(5, 7),
    especialidad: d.slice(7, 9),
    despacho: d.slice(9, 12),
    codigoDespacho: d.slice(0, 12),
    anio: Number(d.slice(12, 16)),
    consecutivo: d.slice(16, 21),
    instancia: d.slice(21, 23),
  };
}

// 03 Consejo de Estado, 23 tribunal administrativo, 33 juzgado administrativo → SAMAI.
// Especialidad 05 (laboral) desde 2024 → probablemente SIUGJ (heurística; se confirma si la CPNU no lo encuentra).
export function jurisdiccion(info: InfoRadicado): Jurisdiccion {
  if (['03', '23', '33'].includes(info.corporacion)) return 'contencioso';
  if (info.especialidad === '05' && info.anio >= 2024) return 'laboral_siugj';
  return 'ordinaria';
}

// Un proceso que sube de instancia conserva los 21 primeros dígitos y cambia los dos últimos.
export function variantesInstancia(r: string): string[] {
  const d = limpiar(r);
  return ['00', '01', '02', '03', '04', '05', '06'].map((x) => d.slice(0, 21) + x);
}

// Radicados escritos con o sin separadores dentro de un texto.
const RE_RADICADO = /\b\d{5}[-\s.]?\d{2}[-\s.]?\d{2}[-\s.]?\d{3}[-\s.]?\d{4}[-\s.]?\d{5}[-\s.]?\d{2}\b/g;

export function buscarRadicados(texto: string): string[] {
  const encontrados = (texto.match(RE_RADICADO) ?? []).map(limpiar).filter((x) => x.length === 23);
  return [...new Set(encontrados)];
}
