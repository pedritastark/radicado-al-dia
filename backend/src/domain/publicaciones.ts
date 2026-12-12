// Lectura de Publicaciones Procesales (portal de la Rama, sin API): reglas puras sobre el HTML y los nombres de archivo.
// Los nombres de archivo pueden traer nombres de personas: de ellos solo sale el año-consecutivo y un tipo reconocido.

export interface Referencia { anio: number; consecutivo: number; juzgado: string | null }
export interface DocumentoPublicado { url: string; titulo: string; refs: Referencia[] }
export interface Publicacion { id: string; fecha: string; tipo: string; url: string; refs: Referencia[]; docs: DocumentoPublicado[] }
export interface PublicacionLista { id: string; fecha: string; tipo: string; url: string; titulo: string; despacho: string | null }

const decodificar = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const aTexto = (h: string) => decodificar(h.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function leerLista(html: string): { publicaciones: PublicacionLista[]; paginas: number } {
  // Si falta el contenedor de resultados, la página cambió: es una falla, no "sin publicaciones".
  if (!html.includes('publicacionesVOsSearchContainer')) throw new Error('La página de Publicaciones Procesales cambió de formato');
  const publicaciones: PublicacionLista[] = [];
  for (const bloque of html.split('class="titulo-publicacion').slice(1)) {
    const enlace = bloque.match(/<a[^>]+href="([^"]*articleId=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    const fecha = bloque.match(/Fecha de Publicaci[^<]*<\/i>\s*(\d{4}-\d{2}-\d{2})/);
    if (!enlace || !fecha) throw new Error('La página de Publicaciones Procesales cambió de formato');
    publicaciones.push({
      id: enlace[2], url: decodificar(enlace[1]), titulo: aTexto(enlace[3]), fecha: fecha[1],
      tipo: aTexto(bloque.match(/Tipo de publicaci[^:]*:([^<]*)/)?.[1] ?? ''),
      despacho: bloque.match(/Despacho:\s*(\d{12})/)?.[1] ?? null,
    });
  }
  return { publicaciones, paginas: Number(html.match(/P[aá]gina \d+ de (\d+)/)?.[1] ?? 1) };
}

export function leerDocumentos(html: string, base: string): { nombre: string; url: string }[] {
  return [...html.matchAll(/<a[^>]+href="([^"]*get_file[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ url: new URL(decodificar(m[1]), base).href, nombre: aTexto(m[2]) }));
}

// "2016-342Auto", "2026-00158 Auto", "Ord202500031Auto", "017-2011-384Auto" o el radicado completo.
export function referencias(nombre: string): Referencia[] {
  const refs: Referencia[] = [];
  const sinRadicados = nombre.replace(/(?<!\d)\d{9}(\d{3})(\d{4})(\d{5})\d{2}(?!\d)/g, (_, j, a, c) => {
    refs.push({ anio: Number(a), consecutivo: Number(c), juzgado: j });
    return ' ';
  });
  const re = /(?<!\d)(?:(\d{3})[-_ ])?((?:19|20)\d{2})(?:[-_ ]+(\d{1,5})(?!\d)|(\d{5})(?!\d))/g;
  for (const m of sinRadicados.matchAll(re)) {
    const resto = sinRadicados.slice(m.index! + m[0].length);
    // "2026-12-11" es una fecha, no el proceso 12 de 2026.
    if (m[3] && m[3].length <= 2 && /^[-_ ]\d{1,2}(?!\d)/.test(resto)) continue;
    refs.push({ anio: Number(m[2]), consecutivo: Number(m[3] ?? m[4]), juzgado: m[1] ?? null });
  }
  return refs;
}

export function menciona(refs: Referencia[], radicado: string): boolean {
  const juzgado = radicado.slice(9, 12);
  const anio = Number(radicado.slice(12, 16));
  const consecutivo = Number(radicado.slice(16, 21));
  return refs.some((r) => r.anio === anio && r.consecutivo === consecutivo && (!r.juzgado || r.juzgado === juzgado));
}

// Tipos que se reconocen en el nombre del archivo. El orden importa: el más específico primero.
const TIPOS: [RegExp, string][] = [
  [/(reprograma|aplaza).*audiencia/, 'Auto que reprograma audiencia'],
  [/(fija|senala).*audiencia/, 'Auto que fija fecha de audiencia'],
  [/remate/, 'Auto sobre remate'],
  [/audiencia/, 'Auto sobre audiencia'],
  [/(fija|senala) fecha/, 'Auto que señala fecha'],
  [/sentencia/, 'Sentencia'],
  [/inadmite/, 'Auto que inadmite'],
  [/rechaza/, 'Auto que rechaza'],
  [/admite/, 'Auto que admite'],
  [/mandamiento/, 'Auto sobre mandamiento de pago'],
  [/seguir adelante/, 'Auto que ordena seguir adelante la ejecución'],
  [/traslado/, 'Traslado'],
  [/termina/, 'Auto que termina el proceso'],
  [/suspende/, 'Auto que suspende el proceso'],
  [/medida|embargo/, 'Auto sobre medidas cautelares'],
  [/(aprueba|liquida).*(costas|credito)|liquidacion/, 'Auto sobre liquidación'],
  [/obedezcase|cumplase/, 'Auto de obedézcase y cúmplase'],
  [/repone|reposicion|recurso|apelacion|impugnacion/, 'Auto sobre recurso'],
  [/desistimiento/, 'Auto sobre desistimiento'],
  [/requiere/, 'Auto que requiere'],
  [/personeria/, 'Auto que reconoce personería'],
  [/oficiar/, 'Auto que ordena oficiar'],
];

export function tipoDocumento(nombre: string): string {
  const t = nombre.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, '$1 $2').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[_-]+/g, ' ');
  return TIPOS.find(([re]) => re.test(t))?.[1] ?? 'Documento publicado por el despacho';
}

export function armarPublicacion(p: Omit<PublicacionLista, 'despacho'>, docs: { nombre: string; url: string }[]): Publicacion {
  return {
    id: p.id, fecha: p.fecha, tipo: p.tipo, url: p.url, refs: referencias(p.titulo),
    docs: docs.map((d) => ({ url: d.url, titulo: tipoDocumento(d.nombre), refs: referencias(d.nombre) })),
  };
}

// Si ningún archivo dice de qué proceso es, no se puede afirmar que el proceso no esté: hay que avisar.
export const sinIdentificar = (p: Publicacion) => !p.refs.length && p.docs.every((d) => !d.refs.length);
