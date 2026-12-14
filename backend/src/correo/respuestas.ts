import { parsear } from '../domain/radicado.js';
import { nombreDespacho } from '../domain/texto.js';

// Respuestas de trámite a los correos de los despachos. Idea tomada de VIGILO (MIT), dominio/respuestas.py.
//
// Son plantillas de LitiGO llenadas con datos que constan (radicado, despacho, fechas); lo que no se sabe va entre
// [corchetes] para que la abogada lo complete. El modelo no escribe ni una palabra del borrador ni elige a quién va:
// el destinatario es el remitente oficial del correo o el correo del despacho que ya está en el proceso.
// La app NO envía nada: entrega un enlace de redacción de Gmail y un mailto, y ella decide. Puro: sin red ni base.

export const ACCIONES = ['confirmar_recibo', 'confirmar_asistencia', 'pedir_enlace_audiencia', 'pedir_enlace_expediente', 'enviar_datos_contacto'] as const;
export type Accion = (typeof ACCIONES)[number];

export const TITULOS: Record<Accion, string> = {
  confirmar_recibo: 'Confirmar recibo',
  confirmar_asistencia: 'Confirmar asistencia a la audiencia',
  pedir_enlace_audiencia: 'Pedir el enlace de la audiencia',
  pedir_enlace_expediente: 'Pedir el enlace o acceso al expediente',
  enviar_datos_contacto: 'Enviar datos de contacto',
};
const ASUNTOS: Record<Accion, string> = {
  confirmar_recibo: 'Confirmación de recibo',
  confirmar_asistencia: 'Confirmación de asistencia a audiencia',
  pedir_enlace_audiencia: 'Solicitud del enlace de conexión a la audiencia',
  pedir_enlace_expediente: 'Solicitud de acceso al expediente',
  enviar_datos_contacto: 'Datos de contacto',
};

/** De qué trata el correo, en la lista cerrada común a las reglas y a la IA. */
export type TipoMensaje = 'citacion_audiencia' | 'expediente_compartido' | 'notificacion_providencia' | 'requerimiento' | 'acuse' | 'otro';

export interface MensajeParaResponder {
  tipo: TipoMensaje;
  radicado: string;
  fecha: string; // ISO del correo
  audiencia: string | null; // fecha y hora (o solo fecha) de la audiencia citada, si consta
  conSala: boolean; // el correo ya trae el enlace de conexión
}
export interface Contexto {
  despacho: string | null;
  nombre: string | null; // de la abogada
  correo: string; // su correo inscrito
}

/**
 * Qué borradores se ofrecen. Ninguno si lo que pide es de fondo (requerimiento: eso lo responde la abogada, no una
 * plantilla), ni para un acuse u otro correo. En lo contencioso el acceso se pide por la ventanilla de SAMAI.
 */
export function accionesPara(m: Pick<MensajeParaResponder, 'tipo' | 'radicado' | 'conSala'>): Accion[] {
  const contencioso = ['03', '23', '33'].includes(parsear(m.radicado)?.corporacion ?? '');
  const expediente: Accion[] = contencioso ? [] : ['pedir_enlace_expediente'];
  switch (m.tipo) {
    case 'citacion_audiencia':
      return ['confirmar_recibo', 'confirmar_asistencia', ...(m.conSala ? [] : ['pedir_enlace_audiencia' as const]), 'enviar_datos_contacto'];
    case 'expediente_compartido':
    case 'notificacion_providencia':
      return ['confirmar_recibo', ...expediente];
    default:
      return [];
  }
}

const DIRECCION = /^[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/;
// Buzones que solo envían (SAMAI, SIUGJ, no-reply): contestarles no llega a nadie.
const AUTOMATICO = /(^|[._-])no-?reply|^noresponder|^samai@|^notificaciones1siugj@/;

/** Dirección bien escrita de un dominio oficial de la Rama. */
export function esDireccionOficial(para: string, dominios: readonly string[]): boolean {
  const d = para.trim().toLowerCase();
  const dominio = d.split('@')[1] ?? '';
  return DIRECCION.test(d) && dominios.some((o) => dominio === o || dominio.endsWith('.' + o));
}

/**
 * A quién va la respuesta: el remitente oficial del correo, salvo que sea un buzón que solo envía; si no, el correo
 * del despacho que ya tiene el proceso. null si ninguno es oficial: entonces no se ofrece borrador.
 */
export function destinatario(remitente: string | null, correoDespacho: string | null, dominios: readonly string[], automaticos: string[] = []): string | null {
  const r = remitente?.trim().toLowerCase() ?? '';
  if (r && esDireccionOficial(r, dominios) && !AUTOMATICO.test(r) && !automaticos.includes(r)) return r;
  const d = correoDespacho?.trim().toLowerCase() ?? '';
  return d && esDireccionOficial(d, dominios) ? d : null;
}

export const formatoRadicado = (r: string) => r.replace(/^(\d{5})(\d{2})(\d{2})(\d{3})(\d{4})(\d{5})(\d{2})$/, '$1-$2-$3-$4-$5-$6-$7');
const ZONA = 'America/Bogota';
const fechaTexto = (f: string) =>
  new Date(f.length === 10 ? `${f}T12:00:00-05:00` : f).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA });
const horaTexto = (f: string) => new Date(f).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: ZONA });
const cuando = (audiencia: string | null) =>
  !audiencia ? '[fecha y hora de la audiencia]' : audiencia.length === 10 ? `el ${fechaTexto(audiencia)} a las [hora]` : `el ${fechaTexto(audiencia)} a las ${horaTexto(audiencia)}`;

/** Asunto y cuerpo del borrador. Mismo estilo que el pedido de acceso (servicios/borrador.ts). */
export function borrador(accion: Accion, m: MensajeParaResponder, c: Contexto): { asunto: string; cuerpo: string } {
  const numero = formatoRadicado(m.radicado);
  const parrafos: Record<Accion, string[]> = {
    confirmar_recibo: [`Confirmo el recibo del correo enviado por el despacho el ${fechaTexto(m.fecha)} en el proceso de la referencia.`],
    confirmar_asistencia: [`Confirmo mi asistencia a la audiencia programada para ${cuando(m.audiencia)} en el proceso de la referencia.`],
    pedir_enlace_audiencia: [
      `Respetuosamente solicito el enlace de conexión a la audiencia programada para ${cuando(m.audiencia)} en el proceso de la referencia.`,
      '',
      'Agradezco enviarlo en respuesta a este correo.',
    ],
    pedir_enlace_expediente: [`Respetuosamente solicito se me comparta el enlace de acceso al expediente electrónico del proceso con radicado ${numero}.`],
    enviar_datos_contacto: [
      'Para efectos del proceso de la referencia, informo mis datos de contacto:',
      '',
      `Correo electrónico: ${c.correo}`,
      'Teléfono: [teléfono de contacto]',
    ],
  };
  const cuerpo = [
    c.despacho ? `Señores ${nombreDespacho(c.despacho)}:` : 'Señores [nombre del despacho]:',
    '',
    `Referencia: proceso con radicado ${numero}.`,
    '',
    ...parrafos[accion],
    '',
    'Cordialmente,',
    c.nombre?.trim() || '[su nombre]',
    'T. P. [número de tarjeta profesional]',
  ].join('\n');
  return { asunto: `${ASUNTOS[accion]} · Rad. ${numero}`, cuerpo };
}

/** Los corchetes que faltan por llenar, sin repetir. */
export const faltantes = (cuerpo: string) => [...new Set(cuerpo.match(/\[[^[\]\n]+\]/g) ?? [])];

const enc = encodeURIComponent;
/** Ventana de redacción de Gmail con el borrador puesto. Es un correo nuevo: lo abre su navegador, con su sesión. */
export const urlGmail = (para: string, asunto: string, cuerpo: string, cuenta?: string | null) =>
  `https://mail.google.com/mail/?${cuenta ? `authuser=${enc(cuenta)}&` : ''}view=cm&fs=1&to=${enc(para)}&su=${enc(asunto)}&body=${enc(cuerpo)}`;
/** Para cualquier programa de correo. Los saltos de línea van como %0D%0A (RFC 6068). */
export const mailto = (para: string, asunto: string, cuerpo: string) =>
  `mailto:${enc(para).replace('%40', '@')}?subject=${enc(asunto)}&body=${enc(cuerpo.replace(/\n/g, '\r\n'))}`;

export interface BorradorRespuesta {
  accion: Accion;
  titulo: string;
  para: string;
  asunto: string;
  cuerpo: string;
  faltan: string[];
  gmail: string;
  mailto: string;
}

/** Los borradores que se le ofrecen para este correo, listos para abrir. Vacío si no hay a quién contestar. */
export function armarBorradores(m: MensajeParaResponder, c: Contexto, para: string | null, cuenta?: string | null): BorradorRespuesta[] {
  if (!para) return [];
  return accionesPara(m).map((accion) => {
    const { asunto, cuerpo } = borrador(accion, m, c);
    return { accion, titulo: TITULOS[accion], para, asunto, cuerpo, faltan: faltantes(cuerpo), gmail: urlGmail(para, asunto, cuerpo, cuenta), mailto: mailto(para, asunto, cuerpo) };
  });
}
