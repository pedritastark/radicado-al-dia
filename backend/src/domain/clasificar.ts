import type { CategoriaEvento } from './tipos.js';

// Clasificación por el tipo de actuación. No lee el contenido de la providencia ni interpreta.
// El orden importa: "MEMORIALES AL DESPACHO" es memorial, no secretaría.
const REGLAS: [RegExp, CategoriaEvento][] = [
  [/memorial/i, 'memorial'],
  [/estado|notifica|comunicaci[oó]n|fijaci[oó]n|edicto|traslado/i, 'estado_notificacion'],
  [/audiencia/i, 'audiencia'],
  [/sentencia|\bauto\b|fallo/i, 'providencia'],
  [/reparto|radicaci[oó]n|expediente digital/i, 'reparto'],
  [/archivo|devoluci[oó]n|corte constitucional|remite/i, 'cierre'],
  [/secretar|recibo providencia|al despacho|constancia|oficio/i, 'secretaria'],
];

export function categorizar(tipoActuacion: string): CategoriaEvento {
  const t = tipoActuacion.trim();
  for (const [re, cat] of REGLAS) if (re.test(t)) return cat;
  return 'otro';
}

// Lo que se destaca en "requiere atención". Es una regla sobre el tipo, no un juicio jurídico.
const DESTACADAS: CategoriaEvento[] = ['providencia', 'estado_notificacion', 'memorial', 'audiencia', 'cierre'];
export const esDestacada = (c: CategoriaEvento) => DESTACADAS.includes(c);

// En SAMAI las notificaciones listan los destinatarios en la anotación.
export function notificadoA(nombreAbogado: string | null, anotacion: string | null): boolean {
  if (!nombreAbogado || !anotacion) return false;
  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase();
  return norm(anotacion).includes(norm(nombreAbogado));
}
