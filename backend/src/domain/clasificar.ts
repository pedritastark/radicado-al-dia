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

// Minúsculas, sin tildes y con un solo espacio entre palabras: "  FIJACIÓN   Estado " → "fijacion estado".
export const simplificar = (nombre: string) =>
  nombre.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Categoría de una actuación por su nombre oficial, para "en qué va cada proceso" (domain/hitos.ts).
// Va aparte de categorizar(): esa alimenta los tipos que ya usan memoriales, bandeja y avisos, y no cambia.
// Idea tomada de VIGILO (MIT): catálogo de 67 actuaciones reales de la CPNU, comparadas sin tildes ni espacios de más
// ("Fijacion Estado", "Auto Inadmite  Auto No Avoca").
export type CategoriaActuacion = 'decision' | 'fijacion_estado' | 'memorial' | 'al_despacho' | 'otra';

// En orden: la primera que coincide gana.
const CATALOGO: [RegExp, CategoriaActuacion][] = [
  // Autos y sentencias. "Auto agrega memorial" es la decisión del juez sobre el escrito; "Autorización…" no es un auto.
  [/^(auto|sentencia|fallo)\b/, 'decision'],
  // "Al despacho", "Memorial al despacho", "Memoriales al despacho", "Al despacho por reparto", "Ingreso al despacho"
  [/\bal despacho\b/, 'al_despacho'],
  // "Fijación estado", "Fijación de estados"; en SAMAI, "Por estado" y "Notificación por estado"
  [/^fijacion (de )?estados?\b|^(notificacion )?por estados?\b/, 'fijacion_estado'],
  // "Recepción memorial", "Agregar memorial", "Recibe memoriales online", "Memoriales"
  [/\bmemoriale?s?\b/, 'memorial'],
];

export function categoriaActuacion(nombre: string): CategoriaActuacion {
  const t = simplificar(nombre);
  for (const [re, cat] of CATALOGO) if (re.test(t)) return cat;
  return 'otra';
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
