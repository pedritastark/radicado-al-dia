import { buscarRadicados } from '../domain/radicado.js';
import { normalizarFecha } from '../domain/fechas.js';
import { radicadosEnEnlaces } from './enlaces.js';
import type { CorreoCrudo } from './leer.js';

// Antes de cualquier procesamiento (incluido un modelo de IA) se enmascara la clave temporal.
export function enmascararClave(texto: string): { texto: string; habiaClave: boolean } {
  const re = /((?:clave|contrase[nñ]a|c[oó]digo(?: de acceso| de verificaci[oó]n)?|token)\s*(?:temporal)?\s*[:=]?\s*)(\S{4,})/gi;
  let habiaClave = false;
  const limpio = texto.replace(re, (_m, pre) => { habiaClave = true; return `${pre}[CLAVE OCULTA]`; });
  return { texto: limpio, habiaClave };
}

// Fecha de vencimiento si el correo la trae ("vence", "vigente hasta", "disponible hasta", "expira").
export function extraerVencimiento(texto: string): string | null {
  const m = texto.match(/(vence|vencimiento|vigente hasta|disponible hasta|expira)[^\d]{0,30}(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i);
  return m ? normalizarFecha(m[2]) : null;
}

// Fecha y hora de audiencia: "17/12/2026 a las 9:00 a. m." o "2026-12-17 09:00".
export function extraerFechaHora(texto: string): string | null {
  const m = texto.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})[^\d]{0,15}(\d{1,2}):(\d{2})\s*(a\.?\s?m\.?|p\.?\s?m\.?)?/i);
  if (!m) return null;
  const dia = normalizarFecha(m[1]);
  let h = Number(m[2]);
  if (m[4] && /p/i.test(m[4]) && h < 12) h += 12;
  if (m[4] && /a/i.test(m[4]) && h === 12) h = 0;
  return dia ? `${dia}T${String(h).padStart(2, '0')}:${m[3]}:00-05:00` : null;
}

export function extraer(c: CorreoCrudo) {
  const { texto: seguro, habiaClave } = enmascararClave(c.texto);
  const todo = `${c.asunto}\n${seguro}`;
  const escritos = buscarRadicados(todo);
  return {
    // SAMAI a veces solo escribe "2026-00123-00": el radicado completo va en el enlace del proceso.
    radicados: escritos.length ? escritos : radicadosEnEnlaces(c.enlaces),
    vence: extraerVencimiento(seguro),
    fechaHora: extraerFechaHora(seguro),
    numeroSolicitud: todo.match(/solicitud\s+No\.?\s*(\d+)/i)?.[1] ?? null,
    // El mismo aviso directo y reenviado trae el mismo número: con él se guarda una sola vez.
    numeroNotificacion: seguro.match(/notificaci[oó]n\s+No\.?\s*(\d+)/i)?.[1] ?? null,
    // "dispuso Sentencia en la tutela de la referencia": el asunto de SAMAI no dice qué se notifica.
    actoNotificado: seguro.match(/\bdispuso\b([^.]{0,60})/i)?.[1] ?? '',
    claveRecibida: habiaClave,
  };
}
