import { config } from '../config.js';
import type { CorreoCrudo } from './leer.js';

export type TipoCorreo =
  | 'expediente_sgde'
  | 'expediente_onedrive'
  | 'acceso_samai'
  | 'notificacion_samai'
  | 'notificacion_siugj'
  | 'notificacion_tyba'
  | 'citacion_audiencia'
  | 'acuse_memorial'
  | 'otro_oficial';

// Reglas por remitente, asunto y enlaces. Los patrones del SGDE están por confirmar con los correos sintéticos.
export function clasificarCorreo(c: CorreoCrudo): TipoCorreo {
  const a = c.asunto.toLowerCase();
  const t = c.texto.toLowerCase();
  const todo = `${a}\n${t}`;
  if (c.remitente === config.correo.remitenteSiugj) return 'notificacion_siugj';
  if (/audiencia/.test(a) || (/audiencia/.test(t) && /(teams\.microsoft|lifesize|meet\.|zoom\.)/.test(t))) return 'citacion_audiencia';
  if (/sharepoint\.com|onedrive|1drv\.ms/.test(t)) return 'expediente_onedrive';
  if (/(compart|expediente)/.test(a) && /(clave|c[oó]digo|token|enlace|link)/.test(todo)) return 'expediente_sgde';
  if (/procesojudicial\.ramajudicial\.gov\.co\/justicia21/.test(t)) return 'notificacion_tyba';
  if (c.remitente.endsWith('consejodeestado.gov.co')) {
    if (/acceso/.test(a) && /(asign|autoriz)/.test(todo)) return 'acceso_samai';
    if (/memorial|solicitud no/.test(todo) && /(recib|radic)/.test(todo)) return 'acuse_memorial';
    return 'notificacion_samai';
  }
  if (/memorial/.test(a) && /(recib|radic)/.test(todo)) return 'acuse_memorial';
  return 'otro_oficial';
}
