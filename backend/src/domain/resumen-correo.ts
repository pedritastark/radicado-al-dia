import { diaBogota, diasEntre } from './fechas.js';
import { textoHito, type TipoVencimiento } from './cadencia.js';

// Resumen diario por correo: asunto, HTML y texto plano a partir de datos ya armados. Puro: sin base, sin red, sin reloj.
// Solo metadatos (tipo, radicado, despacho, fechas, enlaces oficiales). Nunca nombres de partes, anotaciones, asuntos
// ni cuerpos de correo, ni el título o la nota de las tareas (los escribe el abogado y pueden traer nombres).
// Los procesos con reserva salen como "Proceso con reserva", sin radicado, despacho, fecha ni enlace.

export const RESERVA = 'Proceso con reserva';
export const AVISO_PIE = 'Aviso informativo: no reemplaza la notificación judicial ni modifica los términos.';

export interface NovedadCorreo {
  reservado: boolean;
  tipo: string; // tipo de actuación tal como la registró la fuente
  radicado: string;
  despacho: string;
  fecha: string; // fecha oficial (YYYY-MM-DD o ISO)
  url: string | null; // fuente oficial
  fuente: string; // CPNU, SAMAI, Publicaciones Procesales…
}

export interface FechaCorreo {
  reservado: boolean;
  tipo: TipoVencimiento; // audiencia | enlace | tarea
  fecha: string; // YYYY-MM-DD o ISO con hora
  radicado: string;
  despacho: string;
  detalle?: string | null; // tipo de audiencia ("Audiencia inicial"); nunca el título de una tarea
}

export interface RevisionCorreo {
  enCurso: boolean; // hay una revisión corriendo al armar el correo
  ultima: string | null; // fin (ISO) de la última revisión completa
  // Fuentes que no respondieron el día de esa revisión y en cuántos procesos.
  noRevisadas: { fuente: string; procesos: number }[];
  procesosSinRevisar: number; // procesos sin ninguna fila de control ese día
}

export interface DatosResumenCorreo {
  hoy: string; // YYYY-MM-DD, Bogotá
  desde: string; // día hábil anterior: desde cuándo se listan las novedades
  conteos: { sinRevisar: number; urgentes: number };
  novedades: NovedadCorreo[];
  fechas: FechaCorreo[];
  revision: RevisionCorreo;
  urlApp: string; // dónde abrir LitiGO
  urlBaja: string; // enlace de baja, con el token del usuario
}

export interface ResumenCorreo {
  asunto: string;
  html: string;
  texto: string;
  conteos: { novedades: number; audiencias: number; enlaces: number; tareas: number; reservados: number };
}

export const MAX_NOVEDADES = 25;
export const MAX_FECHAS = 30;

const TZ = 'America/Bogota';
const fechaDe = (f: string) => new Date(f.length === 10 ? `${f}T12:00:00-05:00` : f);
const diaCorto = (f: string) => fechaDe(f).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }).replace(/\./g, '');
const diaLargo = (f: string) => fechaDe(f).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).replace(/\s/g, ' ');
const conHora = (f: string) => f.length > 10;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Solo enlaces web; cualquier otra cosa (javascript:, mailto:, vacío) no se pone en el correo.
const enlaceSeguro = (u: string | null | undefined) => (u && /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : null);
const radCorto = (r: string) => (r.length === 23 ? `${r.slice(0, 12)}-${r.slice(12, 16)}-${r.slice(16, 21)}-${r.slice(21)}` : r);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
function lista(partes: string[]): string {
  if (partes.length <= 1) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
}

/** Frases del estado de la revisión. Si una fuente no respondió se dice que no se revisó, nunca "sin novedades". */
export function frasesRevision(hoy: string, r: RevisionCorreo): { completa: boolean; deHoy: boolean; frases: string[] } {
  const frases: string[] = [];
  if (r.enCurso) frases.push('Hay una revisión de las fuentes en curso: lo que encuentre se verá en LitiGO.');
  if (!r.ultima) {
    frases.push('Todavía no hay una revisión terminada de tus procesos: no se puede decir que no haya novedades.');
    return { completa: false, deHoy: false, frases };
  }
  const dia = diaBogota(r.ultima);
  const deHoy = dia === hoy;
  const cuando = deHoy ? 'hoy' : diasEntre(dia, hoy) === 1 ? 'ayer' : `el ${diaLargo(dia)}`;
  // La hora ya termina en punto ("6:20 a. m."): no se agrega otro.
  if (deHoy) frases.push(`La revisión de hoy terminó a las ${hora(r.ultima)}`);
  else frases.push(`La revisión de hoy todavía no ha corrido. Lo que sigue viene de la revisión ${cuando === 'ayer' ? 'de ayer' : `del ${diaLargo(dia)}`}, que terminó a las ${hora(r.ultima)}`);
  const Cuando = cuando.charAt(0).toUpperCase() + cuando.slice(1);
  for (const f of r.noRevisadas) frases.push(`${Cuando} no se revisó ${f.fuente} (${plural(f.procesos, 'proceso', 'procesos')}).`);
  if (r.procesosSinRevisar > 0) frases.push(`${Cuando} no se revisaron ${plural(r.procesosSinRevisar, 'proceso', 'procesos')} en ninguna fuente.`);
  const completa = !r.noRevisadas.length && !r.procesosSinRevisar;
  if (completa) frases.push(`${deHoy ? 'Hoy' : 'En esa revisión'} respondieron todas las fuentes.`);
  return { completa, deHoy, frases };
}

interface Fila { titulo: string; lineas: string[]; enlace: string | null; textoEnlace: string }

function filaNovedad(n: NovedadCorreo): Fila {
  if (n.reservado) return { titulo: RESERVA, lineas: ['Consúltalo en LitiGO o directamente en el despacho.'], enlace: null, textoEnlace: '' };
  return {
    titulo: n.tipo,
    lineas: [`Radicado ${radCorto(n.radicado)}`, n.despacho, `Fecha oficial: ${diaCorto(n.fecha)} · ${n.fuente}`],
    enlace: enlaceSeguro(n.url), textoEnlace: `Ver en ${n.fuente}`,
  };
}

function filaFecha(hoy: string, f: FechaCorreo): Fila {
  if (f.reservado) return { titulo: RESERVA, lineas: ['Consúltalo en LitiGO o directamente en el despacho.'], enlace: null, textoEnlace: '' };
  const cuando = f.tipo === 'audiencia' && conHora(f.fecha) ? `${diaCorto(f.fecha)}, ${hora(f.fecha)}` : diaCorto(f.fecha);
  const detalle = f.tipo === 'audiencia' ? (f.detalle || 'Audiencia') : f.tipo === 'enlace' ? 'Enlace del expediente' : 'Tarea';
  return {
    titulo: textoHito(f.tipo, hoy, f.fecha),
    lineas: [`${detalle} · ${cuando}`, `Radicado ${radCorto(f.radicado)}`, f.despacho],
    enlace: null, textoEnlace: '',
  };
}

export function asuntoResumen(d: DatosResumenCorreo, c: ResumenCorreo['conteos'], completa: boolean, deHoy: boolean): string {
  const partes: string[] = [];
  if (c.novedades) partes.push(plural(c.novedades, 'novedad', 'novedades'));
  if (c.audiencias) partes.push(`${plural(c.audiencias, 'audiencia', 'audiencias')} esta semana`);
  if (c.enlaces) partes.push(plural(c.enlaces, 'enlace por vencer', 'enlaces por vencer'));
  if (c.tareas) partes.push(plural(c.tareas, 'tarea con fecha', 'tareas con fecha'));
  if (partes.length) return `LitiGO · ${lista(partes)}`;
  // Sin nada que listar: solo se dice "nada nuevo" si en la última revisión respondieron todas las fuentes.
  if (completa) return `LitiGO · Nada nuevo desde el ${diaLargo(d.desde)}`;
  const noRev = d.revision.noRevisadas.map((f) => f.fuente);
  return noRev.length && deHoy
    ? `LitiGO · Hoy no se revisó ${lista(noRev)}`
    : 'LitiGO · Resumen del día (revisión incompleta)';
}

// Estilos en línea: los clientes de correo ignoran las hojas de estilo.
const S = {
  cuerpo: 'margin:0;padding:0;background:#f4f5f7;',
  caja: 'max-width:600px;margin:0 auto;padding:24px 16px;font-family:Arial,Helvetica,sans-serif;color:#1a1f2b;font-size:16px;line-height:1.5;',
  h1: 'font-size:20px;margin:0 0 4px;color:#14284b;',
  h2: 'font-size:17px;margin:24px 0 8px;color:#14284b;',
  sub: 'margin:0 0 16px;color:#4a5263;font-size:14px;',
  cifra: 'display:inline-block;margin:0 16px 8px 0;font-size:15px;',
  item: 'margin:0 0 12px;padding:10px 12px;background:#ffffff;border-left:3px solid #14284b;',
  titulo: 'margin:0;font-weight:bold;',
  linea: 'margin:0;color:#4a5263;font-size:14px;',
  enlace: 'color:#14284b;font-weight:bold;',
  nota: 'margin:0 0 6px;font-size:15px;',
  pie: 'margin:24px 0 0;padding-top:12px;border-top:1px solid #d5d8de;color:#4a5263;font-size:13px;',
  boton: 'display:inline-block;margin:16px 0 0;padding:10px 18px;background:#14284b;color:#ffffff;text-decoration:none;border-radius:4px;font-weight:bold;',
};

const htmlFila = (f: Fila) =>
  `<li style="${S.item}"><p style="${S.titulo}">${esc(f.titulo)}</p>${f.lineas.map((l) => `<p style="${S.linea}">${esc(l)}</p>`).join('')}${
    f.enlace ? `<p style="${S.linea}"><a href="${esc(f.enlace)}" style="${S.enlace}">${esc(f.textoEnlace)}</a></p>` : ''}</li>`;
const textoFila = (f: Fila) => [`- ${f.titulo}`, ...f.lineas.map((l) => `  ${l}`), ...(f.enlace ? [`  ${f.textoEnlace}: ${f.enlace}`] : [])].join('\n');

export function armarResumenCorreo(d: DatosResumenCorreo): ResumenCorreo {
  const novedades = d.novedades.slice(0, MAX_NOVEDADES);
  const fechas = [...d.fechas].sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, MAX_FECHAS);
  const conteos = {
    novedades: d.novedades.length,
    audiencias: d.fechas.filter((f) => f.tipo === 'audiencia').length,
    enlaces: d.fechas.filter((f) => f.tipo === 'enlace').length,
    tareas: d.fechas.filter((f) => f.tipo === 'tarea').length,
    reservados: d.novedades.filter((n) => n.reservado).length + d.fechas.filter((f) => f.reservado).length,
  };
  const { completa, deHoy, frases } = frasesRevision(d.hoy, d.revision);
  const asunto = asuntoResumen(d, conteos, completa, deHoy);
  const urlApp = enlaceSeguro(d.urlApp);
  const urlBaja = enlaceSeguro(d.urlBaja);
  const desde = diaLargo(d.desde);

  const cifras = [
    plural(d.conteos.sinRevisar, 'novedad sin revisar', 'novedades sin revisar'),
    plural(d.conteos.urgentes, 'aviso urgente', 'avisos urgentes'),
  ];
  const filasNov = novedades.map(filaNovedad);
  const filasFec = fechas.map((f) => filaFecha(d.hoy, f));
  const masNov = d.novedades.length - novedades.length;
  const masFec = d.fechas.length - fechas.length;
  // Sin novedades listadas: si la revisión no estuvo completa no se afirma que no las haya.
  const vacioNov = completa ? `No llegaron novedades desde el ${desde}.` : `No hay novedades registradas desde el ${desde}, pero la revisión no estuvo completa: confírmalo en LitiGO.`;

  const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(asunto)}</title></head>
<body style="${S.cuerpo}"><div style="${S.caja}" role="article" aria-label="Resumen diario de LitiGO">
<h1 style="${S.h1}">Tu resumen de LitiGO</h1>
<p style="${S.sub}">${esc(diaLargo(d.hoy))}</p>
<p style="margin:0 0 8px;">${cifras.map((c) => `<span style="${S.cifra}"><strong>${esc(c.split(' ')[0])}</strong> ${esc(c.split(' ').slice(1).join(' '))}</span>`).join('')}</p>
<h2 style="${S.h2}">Estado de la revisión</h2>
${frases.map((f) => `<p style="${S.nota}">${esc(f)}</p>`).join('\n')}
<h2 style="${S.h2}">Novedades desde el ${esc(desde)}</h2>
${filasNov.length ? `<ul style="list-style:none;margin:0;padding:0;">${filasNov.map(htmlFila).join('\n')}</ul>` : `<p style="${S.nota}">${esc(vacioNov)}</p>`}
${masNov > 0 ? `<p style="${S.nota}">Y ${esc(plural(masNov, 'novedad más', 'novedades más'))} en LitiGO.</p>` : ''}
<h2 style="${S.h2}">Próximas fechas</h2>
${filasFec.length ? `<ul style="list-style:none;margin:0;padding:0;">${filasFec.map(htmlFila).join('\n')}</ul>` : `<p style="${S.nota}">No hay audiencias, enlaces por vencer ni tareas con fecha en los próximos 7 días.</p>`}
${masFec > 0 ? `<p style="${S.nota}">Y ${esc(plural(masFec, 'fecha más', 'fechas más'))} en LitiGO.</p>` : ''}
${urlApp ? `<p><a href="${esc(urlApp)}" style="${S.boton}">Abrir LitiGO</a></p>` : ''}
<div style="${S.pie}">
<p style="margin:0 0 6px;">${esc(AVISO_PIE)} Verifica siempre en la fuente oficial.</p>
<p style="margin:0 0 6px;">Lo recibes porque activaste el resumen diario en LitiGO. Solo se envía a tu correo.</p>
${urlBaja ? `<p style="margin:0;"><a href="${esc(urlBaja)}" style="color:#4a5263;">Dejar de recibir este resumen</a></p>` : ''}
</div>
</div></body></html>`;

  const texto = [
    `Tu resumen de LitiGO · ${diaLargo(d.hoy)}`,
    '',
    cifras.join(' · '),
    '',
    'ESTADO DE LA REVISIÓN',
    ...frases,
    '',
    `NOVEDADES DESDE EL ${desde.toUpperCase()}`,
    ...(filasNov.length ? filasNov.map(textoFila) : [vacioNov]),
    ...(masNov > 0 ? [`Y ${plural(masNov, 'novedad más', 'novedades más')} en LitiGO.`] : []),
    '',
    'PRÓXIMAS FECHAS',
    ...(filasFec.length ? filasFec.map((f) => textoFila(f)) : ['No hay audiencias, enlaces por vencer ni tareas con fecha en los próximos 7 días.']),
    ...(masFec > 0 ? [`Y ${plural(masFec, 'fecha más', 'fechas más')} en LitiGO.`] : []),
    '',
    ...(urlApp ? [`Abrir LitiGO: ${urlApp}`, ''] : []),
    '--',
    `${AVISO_PIE} Verifica siempre en la fuente oficial.`,
    'Lo recibes porque activaste el resumen diario en LitiGO. Solo se envía a tu correo.',
    ...(urlBaja ? [`Dejar de recibir este resumen: ${urlBaja}`] : []),
  ].join('\n');

  return { asunto, html, texto, conteos };
}
