import type { EstadoAcceso } from './tipos.js';
import { diasEntre } from './fechas.js';

// El estado sale de la fecha de vencimiento del correo, no de abrir el enlace:
// según el manual de Shelly, la página del SGDE siempre pide el correo aunque la sesión siga vigente.
export function estadoAcceso(vence: string | null, hoy: string, diasAviso: number): EstadoAcceso {
  if (!vence) return 'desconocido';
  const faltan = diasEntre(hoy, vence);
  if (faltan < 0) return 'vencido';
  if (faltan <= diasAviso) return 'por_vencer';
  return 'vigente';
}
