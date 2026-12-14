import { extractText, getDocumentProxy } from 'unpdf';
import { MAXIMO_CARACTERES, recortar } from '../domain/citaciones.js';
import { tapar } from '../domain/privacidad.js';

// Texto de la providencia oficial de un auto, para leer en ella la fecha de la audiencia que fija.
// Idea tomada de VIGILO (MIT), clients/autos.py.
//
// Solo descarga de las dos fuentes de donde salen las providencias (Publicaciones Procesales y la CPNU): la URL viene
// de la base, pero así nunca se pide otra cosa. El PDF y su texto viven solo en memoria: no se guardan ni se registran.
// Lo que sale de aquí ya tiene los nombres, documentos y contactos tapados y viene recortado (se conserva el final).

export const HOSTS: Record<string, 'publicaciones' | 'cpnu'> = {
  'publicacionesprocesales.ramajudicial.gov.co': 'publicaciones',
  'consultaprocesos.ramajudicial.gov.co': 'cpnu',
};
export const MAXIMO_BYTES = 15 * 1024 * 1024;
export const MILISEGUNDOS = 30_000;
const MAX_REDIRECCIONES = 3;

/** La fuente oficial de la URL, o null si no es de una de las dos (o no es https). */
export function fuenteDe(url: string): 'publicaciones' | 'cpnu' | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? HOSTS[u.hostname] ?? null : null;
  } catch {
    return null;
  }
}

/** Si la URL es de un PDF oficial: un documento de la CPNU o un .pdf de Publicaciones. Sirve para elegir `url_fuente`. */
export function esPdfOficial(url: string | null | undefined): boolean {
  if (!url || !fuenteDe(url)) return false;
  const ruta = new URL(url).pathname;
  return /\/Descarga\/Documento\//i.test(ruta) || /\.pdf(?:$|\/)/i.test(ruta);
}

/** La fuente no entregó el PDF (caída, 404, no es un PDF o pasa del tamaño). El motivo no trae contenido. */
export class ProvidenciaNoDisponible extends Error {
  constructor(motivo: string) { super(motivo); this.name = 'ProvidenciaNoDisponible'; }
}

/** Descarga el PDF, en memoria y con tope de tamaño y tiempo. Las redirecciones solo se siguen dentro de los dos hosts. */
export async function descargarPdf(url: string, pedir: typeof fetch = fetch): Promise<Uint8Array> {
  if (!fuenteDe(url)) throw new Error('Solo se descargan providencias de Publicaciones Procesales o de la CPNU');
  const senal = AbortSignal.timeout(MILISEGUNDOS);
  let actual = url;
  let r: Response;
  for (let i = 0; ; i++) {
    try {
      r = await pedir(actual, { redirect: 'manual', signal: senal });
    } catch (e) {
      throw new ProvidenciaNoDisponible(`no respondió (${(e as Error).name})`);
    }
    if (r.status < 300 || r.status >= 400) break;
    const destino = r.headers.get('location');
    const siguiente = destino ? new URL(destino, actual).href : '';
    if (!siguiente || !fuenteDe(siguiente) || i >= MAX_REDIRECCIONES) throw new ProvidenciaNoDisponible('redirigió fuera de la fuente oficial');
    actual = siguiente;
  }
  if (r.status !== 200 || !r.body) throw new ProvidenciaNoDisponible(`HTTP ${r.status} al pedir la providencia`);
  if (Number(r.headers.get('content-length') ?? 0) > MAXIMO_BYTES) throw new ProvidenciaNoDisponible('la providencia pasa de 15 MB');

  const partes: Uint8Array[] = [];
  let total = 0;
  const lector = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAXIMO_BYTES) { await lector.cancel(); throw new ProvidenciaNoDisponible('la providencia pasa de 15 MB'); }
      partes.push(value);
    }
  } catch (e) {
    if (e instanceof ProvidenciaNoDisponible) throw e;
    throw new ProvidenciaNoDisponible(`se cortó la descarga (${(e as Error).name})`);
  }
  const bytes = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { bytes.set(p, i); i += p.byteLength; }
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new ProvidenciaNoDisponible('la providencia no es un PDF');
  return bytes;
}

/** El texto de todas las páginas. Un PDF escaneado (imagen) no tiene texto: devuelve "". */
export async function textoDelPdf(bytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    return text.trim();
  } catch {
    return '';
  }
}

/**
 * La providencia lista para el modelo: descargada de la fuente oficial, con los nombres tapados (los de los sujetos
 * si se conocen; si no, los que se reconocen por contexto) y recortada conservando la parte resolutiva.
 * "" si el PDF no tiene texto. Lanza `ProvidenciaNoDisponible` si la fuente no la entrega.
 */
export async function textoDeProvidencia(url: string, nombres: string[] = [], pedir: typeof fetch = fetch): Promise<string> {
  const texto = await textoDelPdf(await descargarPdf(url, pedir));
  // Se tapa un poco más de lo que se envía, para no partir un nombre justo en el corte.
  return texto ? recortar(tapar(texto.slice(-2 * MAXIMO_CARACTERES), nombres)) : '';
}

export type LeerProvidencia = (url: string, nombres?: string[]) => Promise<string>;
