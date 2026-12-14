// Tapar nombres de personas y documentos de identidad en textos de la fuente antes de mandarlos al modelo.
// Idea tomada de VIGILO (MIT), dominio/privacidad.py. Puro: sin red ni base de datos.
//
// Los autos y los correos de los despachos traen nombres de las partes, testigos y apoderados, y números de cédula.
// Al modelo solo viaja el texto ya tapado; el texto original vive en memoria y no se guarda. Se tapa el nombre
// completo y también cada palabra suya, porque los textos suelen nombrar a la persona a medias. Tapar de más es
// preferible a dejar pasar un nombre.

export const PARTE = '[PARTE]';
export const DOCUMENTO = '[DOCUMENTO]';
export const CONTACTO = '[CONTACTO]';

const sinTilde = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Palabras de 4 letras o más que no identifican a nadie: tapadas, dejarían ilegibles los textos
const GENERICAS = new Set([
  'sociedad', 'compania', 'limitada', 'anonima', 'simplificada', 'acciones', 'empresa', 'grupo',
  'nacion', 'departamento', 'municipio', 'distrito', 'instituto', 'entidad', 'persona', 'personas',
  'herederos', 'indeterminados', 'determinados', 'demas', 'otros', 'otras',
  'colombia', 'colombiana', 'colombiano', 'nacional', 'bogota', 'medellin', 'antioquia', 'cundinamarca', 'cali',
  'banco', 'seguros', 'servicios', 'fondo', 'cooperativa', 'asociacion', 'fundacion', 'corporacion',
  'estado', 'estados', 'secretaria', 'ministerio', 'agencia', 'defensa', 'juridica', 'juridico', 'judicial',
  'publica', 'publico', 'registro', 'registraduria', 'procuraduria', 'procurador', 'defensoria', 'contraloria',
  'fiscalia', 'superintendencia', 'direccion', 'unidad', 'oficina', 'administracion', 'administrativa',
  'administrativo', 'gobernacion', 'alcaldia', 'distrital', 'departamental', 'municipal', 'territorial',
  'tribunal', 'juzgado', 'consejo', 'despacho', 'popular', 'populares', 'especial', 'general',
]);
// Lo que sigue a "señor" sin ser un nombre: el cargo ("señor Juez Civil")
const CARGOS = new Set([
  'juez', 'jueza', 'magistrado', 'magistrada', 'conjuez', 'secretario', 'secretaria', 'fiscal', 'notario',
  'registrador', 'presidente', 'presidenta', 'director', 'directora', 'procuradora', 'personero', 'personera',
]);
const INSTITUCIONALES = new Set([
  'civil', 'circuito', 'laboral', 'penal', 'familia', 'promiscuo', 'superior', 'sala', 'seccion', 'primera',
  'segunda', 'tercera', 'cuarta', 'quinta', 'casacion', 'corte', 'suprema', 'constitucional', 'pequenas', 'causas',
  'competencia', 'multiple', 'ejecucion', 'sentencias', 'garantias', 'conocimiento', 'control', 'litigo', 'cpnu',
  'samai', 'rama', 'gmail', 'audiencia', 'auto', 'sentencia', 'memorial', 'expediente', 'proceso',
]);
const CONECTORES = new Set(['de', 'del', 'la', 'los']);

const MAY = 'A-ZÁÉÍÓÚÑ';
const MIN = 'a-záéíóúñü';
const ENLACE = '(?:\\s+(?:de\\s+la|de\\s+los|del|de))?';
const INICIAL = `[${MAY}][${MIN}]+`;
const MAYUSCULAS = `[${MAY}]{2,}`;
const nombrePropio = (palabra: string, minimo = 2) => `${palabra}(?:${ENLACE}\\s+${palabra}){${minimo - 1},4}(?![\\p{L}\\d_])`;
const SEPARADOR = '\\s*[-:,]?\\s*';

// "el señor Pedro Pérez", "la señora ANA GÓMEZ": tras un trato vale también en mayúsculas sostenidas
const TRAS_TRATO = new RegExp(
  `(?<trato>\\b(?:[Ss]eñora|[Ss]eñor|SEÑORA|SEÑOR|[Ss]ra\\.|[Ss]r\\.|[Dd]oña|DOÑA|[Dd]on|DON))${SEPARADOR}` +
  `(?<nombre>${nombrePropio(INICIAL, 1)}|${nombrePropio(MAYUSCULAS)})`, 'gu');
// "demandante Pedro Pérez": tras un papel en el proceso, solo con mayúscula inicial ("DEMANDANTE INFORMA" no es nombre)
const TRAS_PAPEL = new RegExp(
  `(?<papel>\\b(?:[Dd]emandante|[Dd]emandad[oa]|[Ee]jecutante|[Ee]jecutad[oa]|[Aa]ccionante|[Aa]ccionad[oa]|` +
  `[Aa]poderad[oa]|[Cc]urador[a]?|[Tt]estigo|[Pp]erito|[Cc]ausante)(?:\\s+(?:de\\s+la|del|de))?)${SEPARADOR}` +
  `(?<nombre>${nombrePropio(INICIAL)})`, 'gu');
// Lo que queda de un nombre tapado a medias: el apellido pegado a [PARTE] que cierra la frase
const COLA = new RegExp(
  `\\[PARTE\\](?:\\s+${INICIAL}){1,4}(?=[ \\t]*(?:$|[\\n.,;:)\\-])|\\s+(?:(?:y|e|identificad[oa]|quien|con)\\b|\\[DOCUMENTO\\]|C\\.\\s?C\\.))`,
  'gmu');
// Número de cédula, tarjeta de identidad, cédula de extranjería o NIT
const DOC = /\b(?:C\.?\s?C|T\.?\s?I|C\.?\s?E|NIT)\b\.?(?:\s*(?:No\.?|N°|Nro\.?|#))?\s*\d[\d.\s-]{4,}\d/giu;
// Números de documento sueltos largos con puntos (79.123.456) y correos y teléfonos: siempre
const CEDULA_SUELTA = /\b\d{1,3}(?:\.\d{3}){2,3}\b/gu;
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu;
const TELEFONO = /(?<!\d)(?:\+?57\s?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/gu;

const VARIANTES: Record<string, string> = { a: 'aáàä', e: 'eéèë', i: 'iíìï', o: 'oóòö', u: 'uúùü', n: 'nñ' };
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// El texto como expresión regular que acepta tildes y espacios de más
function flexible(buscado: string): string {
  return [...sinTilde(buscado.toLowerCase())].map((c) => (/\s/.test(c) ? '\\s+' : VARIANTES[c] ? `[${VARIANTES[c]}]` : escapar(c))).join('');
}

function taparPorContexto(texto: string): string {
  const tapar = (m: string, ...args: unknown[]) => {
    const grupos = args[args.length - 1] as { nombre: string };
    const primera = sinTilde(grupos.nombre.split(/\s+/)[0].toLowerCase());
    if (CARGOS.has(primera) || GENERICAS.has(primera)) return m;
    return m.slice(0, m.length - grupos.nombre.length) + PARTE;
  };
  return texto.replace(TRAS_TRATO, tapar).replace(TRAS_PAPEL, tapar);
}

/** Los nombres de "Demandante: <nombre> | Demandado: <nombre>" (formato de sujetos de la CPNU). Solo en memoria. */
export function nombresDeSujetos(sujetos: string | null | undefined): string[] {
  return (sujetos ?? '').split('|').map((p) => (p.includes(':') ? p.split(':').slice(1).join(':') : p).trim()).filter(Boolean);
}

/** `texto` con cada nombre conocido (completo o por palabras), documentos, correos y teléfonos tapados. */
export function tapar(texto: string, nombres: Iterable<string> = []): string {
  if (!texto) return texto;
  let t = taparPorContexto(texto).replace(DOC, DOCUMENTO).replace(CEDULA_SUELTA, DOCUMENTO).replace(CORREO, CONTACTO).replace(TELEFONO, CONTACTO);
  const lista = [...nombres].map((n) => n.trim()).filter(Boolean);
  if (lista.length) {
    const palabras = new Set<string>();
    for (const n of lista) for (const p of n.match(/[\p{L}\d]+/gu) ?? []) {
      if (p.length >= 4 && !/^\d+$/.test(p) && !GENERICAS.has(sinTilde(p.toLowerCase()))) palabras.add(p);
    }
    // Una sola pasada y primero lo más largo: el nombre completo gana
    const alternativas = [...new Set([...lista, ...palabras])].sort((a, b) => b.length - a.length).map(flexible).join('|');
    t = t.replace(new RegExp(`(?<![\\p{L}\\d_])(?:${alternativas})(?![\\p{L}\\d_])`, 'giu'), PARTE);
  }
  t = t.replace(COLA, PARTE);
  return t.replace(/\[PARTE\](?:[\s,.]*\[PARTE\])+/g, PARTE);
}

const NOMBRE_SUELTO = new RegExp(`(?<![\\p{L}\\d_\\[])(?<nombre>${nombrePropio(INICIAL)}|${nombrePropio(MAYUSCULAS)})`, 'gu');

/**
 * Texto libre (lo que la abogada pregunta) sin nombres de personas. Aquí no hay lista de sujetos: además de lo que
 * tapa `tapar`, se tapa toda seguidilla de dos o más palabras con mayúscula inicial (o en mayúsculas sostenidas),
 * salvo que todas sean genéricas, cargos o palabras de despachos ("Juzgado Civil del Circuito" queda).
 */
export function sinNombres(texto: string): string {
  const conocidas = (p: string) => GENERICAS.has(p) || CARGOS.has(p) || CONECTORES.has(p) || INSTITUCIONALES.has(p);
  return tapar(texto).replace(NOMBRE_SUELTO, (m) => {
    const palabras = (m.match(/[\p{L}\d]+/gu) ?? []).map((p) => sinTilde(p.toLowerCase()));
    return palabras.every(conocidas) ? m : PARTE;
  });
}
