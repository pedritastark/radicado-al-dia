// Enlaces de un correo, con el texto sobre el que se hace clic.
export interface Enlace { url: string; texto: string }

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const sinEntidades = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, dec, hex, nombre) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTIDADES[nombre.toLowerCase()] ?? m);

const leerUrl = (s: string): URL | null => { try { return new URL(s); } catch { return null; } };
const esDominio = (u: URL, d: string) => u.hostname === d || u.hostname.endsWith('.' + d);

// Outlook cambia los enlaces por uno suyo ("safelinks") que lleva adentro el original.
export function limpiarEnlace(crudo: string): string | null {
  let u = leerUrl(crudo.trim());
  if (u && esDominio(u, 'safelinks.protection.outlook.com')) u = leerUrl(u.searchParams.get('url') ?? '');
  return u && /^https?:$/.test(u.protocol) ? u.href : null;
}

export function enlacesDeHtml(html: string): Enlace[] {
  const r: Enlace[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = limpiarEnlace(sinEntidades(m[1] ?? m[2]));
    if (url) r.push({ url, texto: sinEntidades(m[3].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() });
  }
  return r;
}

export const enlacesDeTexto = (texto: string): Enlace[] =>
  (texto.match(/https?:\/\/[^\s<>"')\]]+/g) ?? [])
    .map((x) => limpiarEnlace(x.replace(/[.,;:]+$/, ''))).filter((x) => x !== null).map((url) => ({ url, texto: '' }));

// Enlaces que vienen en todos los correos y no llevan al proceso: manuales y videos, ventanilla, validador, portada, redes.
const esAccesorio = (u: URL) =>
  /ventanilla|\/manuales?\/|evalidador|youtu\.?be|facebook|twitter|instagram/i.test(u.href) || /^(www\.)?(consejodeestado|ramajudicial)\.gov\.co$/.test(u.hostname) && u.pathname === '/';

// SAMAI arma el enlace del proceso con el radicado (23 dígitos) y la corporación (7) pegados: list_procesos.aspx?guid=…
const radicadoEnSamai = (u: URL): string | null => {
  if (!esDominio(u, 'consejodeestado.gov.co')) return null;
  const parametro = [...u.searchParams].find(([k]) => /^(guid|numproceso)$/i.test(k))?.[1];
  return parametro?.match(/^(\d{23})(\d{7})?$/)?.[1] ?? null;
};

export const radicadosEnEnlaces = (enlaces: Enlace[]): string[] =>
  [...new Set(enlaces.map((e) => radicadoEnSamai(new URL(e.url))).filter((x) => x !== null))];

// El enlace que lleva a lo notificado. Solo páginas oficiales de la Rama: si el correo trae otra, no se muestra.
// Primero el que nombra este proceso; nunca el que nombra otro.
export function enlaceNotificacion(enlaces: Enlace[], radicado: string): string | null {
  const oficiales = enlaces.map((e) => new URL(e.url))
    .filter((u) => (esDominio(u, 'ramajudicial.gov.co') || esDominio(u, 'consejodeestado.gov.co')) && !esAccesorio(u));
  const delProceso = oficiales.find((u) => u.href.includes(radicado));
  return (delProceso ?? oficiales.find((u) => !radicadoEnSamai(u)))?.href ?? null;
}

// La sala de la audiencia. Una página de consulta de la Rama no lo es.
export const enlaceSala = (enlaces: Enlace[]): string | null =>
  (enlaces.find((e) => /teams\.microsoft|lifesize|meet\.|zoom\./i.test(e.url)) ?? enlaces.find((e) => !/\.gov\.co$/.test(new URL(e.url).hostname)))?.url ?? null;

// Para un expediente el enlace puede ser del SGDE, de SharePoint u otro: se toma el primero que no sea accesorio.
export const enlacePrincipal = (enlaces: Enlace[]): string | null =>
  enlaces.find((e) => !esAccesorio(new URL(e.url)))?.url ?? null;
