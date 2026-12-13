import { config } from '../config.js';
import type { CorreoCrudo } from './leer.js';

export type TipoCorreo =
  | 'expediente_sgde'
  | 'expediente_onedrive'
  | 'acceso_samai'
  | 'notificacion_samai'
  | 'notificacion_siugj'
  | 'notificacion_tyba'
  | 'notificacion_despacho'
  | 'citacion_audiencia'
  | 'acuse_memorial'
  | 'otro_oficial';

// Reglas por remitente, asunto y enlaces. Los patrones del SGDE están por confirmar con los correos sintéticos.
// En un correo reenviado, "remitente" y "asunto" son los del original.
export function clasificarCorreo(c: Pick<CorreoCrudo, 'remitente' | 'asunto' | 'texto' | 'enlaces'>): TipoCorreo {
  const a = c.asunto.toLowerCase();
  const t = `${c.texto}\n${c.enlaces.map((e) => e.url).join('\n')}`.toLowerCase();
  const todo = `${a}\n${t}`;
  if (c.remitente === config.correo.remitenteSiugj) return 'notificacion_siugj';
  if (/audiencia/.test(a) || (/audiencia/.test(t) && /(teams\.microsoft|lifesize|meet\.|zoom\.)/.test(t))) return 'citacion_audiencia';
  if (/sharepoint\.com|onedrive|1drv\.ms/.test(t)) return 'expediente_onedrive';
  if (/(compart|expediente)/.test(a) && /(clave|c[oó]digo|token|enlace|link)/.test(todo)) return 'expediente_sgde';
  if (/procesojudicial\.ramajudicial\.gov\.co\/justicia21/.test(t)) return 'notificacion_tyba';
  const notifica = /\bnotific/.test(a) && !/memorial/.test(a);
  if (/consejodeestado\.gov\.co$/.test(c.remitente) || c.remitente === config.correo.remitenteSamai) {
    if (/acceso/.test(a) && /(asign|autoriz)/.test(todo)) return 'acceso_samai';
    if (notifica) return 'notificacion_samai';
    // En singular: el pie de todos los correos de SAMAI habla de "radicación de memoriales".
    if (/\bmemorial\b|solicitud no/.test(todo) && /(recib|radicad)/.test(todo)) return 'acuse_memorial';
    return 'notificacion_samai';
  }
  if (/memorial/.test(a) && /(recib|radic)/.test(todo)) return 'acuse_memorial';
  if (notifica) return /samai\.consejodeestado\.gov\.co/.test(t) ? 'notificacion_samai' : 'notificacion_despacho';
  return 'otro_oficial';
}
