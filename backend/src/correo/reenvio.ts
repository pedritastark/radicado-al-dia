import { fechaLarga } from '../domain/fechas.js';
import type { CorreoCrudo } from './leer.js';

// Un correo reenviado trae adentro el encabezado del original ("De: … Enviado: … Asunto: …").
// La notificación vale por quien la mandó y el día en que la mandó, no por el reenvío.
// Quien reenvía ya pasó por la verificación de remitente oficial.
export function datosOriginales(c: CorreoCrudo): { remitente: string; fecha: string; asunto: string } {
  const propios = { remitente: c.remitente, fecha: c.fecha, asunto: c.asunto };
  if (!/^\s*(rv|fwd?|reenviado)\s*:/i.test(c.asunto)) return propios;
  const asunto = c.asunto.replace(/^(\s*(rv|fwd?|reenviado)\s*:)+\s*/i, '');
  const i = c.texto.search(/(^|\n)[\s>*]*(De|From):/i);
  const bloque = i < 0 ? '' : c.texto.slice(i, i + 600);
  const remitente = bloque.match(/(?:De|From):[^\n]*?([\w.+-]+@[\w.-]+\w)/i)?.[1].toLowerCase();
  const cuando = bloque.match(/(?:Enviado(?: el)?|Enviados|Fecha|Sent|Date):\**\s*([^\n]+)/i)?.[1];
  return { remitente: remitente ?? c.remitente, fecha: (cuando && fechaLarga(cuando)) || c.fecha, asunto };
}
