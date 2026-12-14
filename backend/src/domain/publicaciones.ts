// Lectura de Publicaciones Procesales (portal de la Rama, sin API): reglas puras sobre el HTML y los nombres de archivo.
// Los nombres de archivo pueden traer nombres de personas: de ellos solo sale el año-consecutivo y un tipo reconocido.

export interface Referencia { anio: number; consecutivo: number; juzgado: string | null }
export interface DocumentoPublicado { url: string; titulo: string; refs: Referencia[] }
// fecha = la de publicación, que puede no ser la del estado (el Juzgado 4 Civil del Circuito de Bogotá publicó el 3 de
// diciembre su estado del 4). fechaEstado y numero salen del título o del detalle; faltan en las guardadas antes.
export interface Publicacion {
  id: string; fecha: string; tipo: string; url: string; refs: Referencia[]; docs: DocumentoPublicado[];
  numero?: string | null; fechaEstado?: string | null; esEstado?: boolean;
}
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

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dosDigitos = (n: number | string) => String(n).padStart(2, '0');

// "04 de diciembre de 2026", "06 nov 2026" o "Estado 134 del 20240806" → "2026-12-04". null si no trae una fecha válida.
export function fechaEnTexto(texto: string): string | null {
  const t = texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const compacta = t.match(/\bdel (\d{4})(\d{2})(\d{2})\b/);
  const larga = t.match(/\b(\d{1,2})(?: de)? ([a-z]{3})[a-z.]*(?: de)? (\d{4})\b/);
  const [anio, mes, dia] = compacta
    ? [Number(compacta[1]), Number(compacta[2]), Number(compacta[3])]
    : larga && MESES.includes(larga[2].replace('set', 'sep')) ? [Number(larga[3]), MESES.indexOf(larga[2].replace('set', 'sep')) + 1, Number(larga[1])] : [0, 0, 0];
  if (!anio) return null;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? `${anio}-${dosDigitos(mes)}-${dosDigitos(dia)}` : null;
}

// Número y fecha del estado. Del título ("Notificación por Estado No.100 de 04 de diciembre de 2026") o, mejor, de los
// datos del detalle ("Estado No." y "Fecha de Estado Electrónico"). Idea tomada de VIGILO (MIT).
export function datosDelTitulo(titulo: string): { numero: string | null; fecha: string | null } {
  const numero = titulo.match(/\bestados?\s*(?:electr[oó]nicos?\s*)?(?:no\.?|n[°º.]+|n[uú]mero)?\s*(\d{1,5})(?!\d)/i)?.[1] ?? null;
  return { numero: numero && String(Number(numero)), fecha: fechaEnTexto(titulo) };
}

export function leerDatosEstado(html: string): { numero: string | null; fecha: string | null } {
  const dato = (titulo: string) => {
    const m = html.match(new RegExp(`datosTitle[^>]*>(?:\\s|<[^>]*>)*${titulo}(?:\\s|<[^>]*>)*</div>\\s*<div[^>]*datosDescription[^>]*>([\\s\\S]*?)</div>`, 'i'));
    return m ? aTexto(m[1]) : '';
  };
  const numero = dato('Estado No\\.?').match(/^\d{1,5}$/)?.[0] ?? null;
  return { numero: numero && String(Number(numero)), fecha: fechaEnTexto(dato('Fecha de Estado Electr[oó]nico')) };
}

// En los resultados también salen traslados, edictos y otros avisos: solo los estados notifican una decisión.
export function esEstadoPublicado(tipo: string, titulo = ''): boolean {
  const t = `${tipo} ${titulo}`;
  return /\bestados?\b/i.test(t) && !/traslado/i.test(t);
}

export function leerDocumentos(html: string, base: string): { nombre: string; url: string }[] {
  return [...html.matchAll(/<a[^>]+href="([^"]*get_file[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map((m) => ({ url: new URL(decodificar(m[1]), base).href, nombre: aTexto(m[2]) }));
}

// Cada juzgado nombra distinto: "2016-342Auto", "2026-00158 Auto", "2025.00463", "Ord202500031Auto", "017-2011-384Auto",
// año, consecutivo e instancia pegados ("20240017500", Manizales), o el radicado completo, con o sin la instancia
// ("17001310300620240017500", "170013103006202400175"). Idea tomada de VIGILO (MIT).
export function referencias(nombre: string): Referencia[] {
  const refs: Referencia[] = [];
  const sinRadicados = nombre.replace(/(?<!\d)\d{9}(\d{3})(\d{4})(\d{5})(?:\d{2})?(?!\d)/g, (_, j, a, c) => {
    refs.push({ anio: Number(a), consecutivo: Number(c), juzgado: j });
    return ' ';
  });
  const re = /(?<!\d)(?:(\d{3})[-_ .])?((?:19|20)\d{2})(?:[-_ .]+(\d{1,5})(?!\d)|(\d{5})(?:\d{2})?(?!\d))/g;
  for (const m of sinRadicados.matchAll(re)) {
    const resto = sinRadicados.slice(m.index! + m[0].length);
    // "2026-12-11" es una fecha, no el proceso 12 de 2026.
    if (m[3] && m[3].length <= 2 && /^[-_ .]\d{1,2}(?!\d)/.test(resto)) continue;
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

export function armarPublicacion(
  p: Omit<PublicacionLista, 'despacho'>, docs: { nombre: string; url: string }[], datos?: { numero: string | null; fecha: string | null },
): Publicacion {
  const delTitulo = datosDelTitulo(p.titulo);
  const esEstado = esEstadoPublicado(p.tipo, p.titulo);
  return {
    id: p.id, fecha: p.fecha, tipo: p.tipo, url: p.url, refs: referencias(p.titulo), esEstado,
    numero: esEstado ? datos?.numero ?? delTitulo.numero : null,
    fechaEstado: esEstado ? datos?.fecha ?? delTitulo.fecha : null,
    docs: docs.map((d) => ({ url: d.url, titulo: tipoDocumento(d.nombre), refs: referencias(d.nombre) })),
  };
}

// Si ningún archivo dice de qué proceso es, no se puede afirmar que el proceso no esté: hay que avisar.
export const sinIdentificar = (p: Publicacion) => !p.refs.length && p.docs.every((d) => !d.refs.length);
