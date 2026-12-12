import { buscarRadicados } from '../domain/radicado.js';
import { normalizarFecha } from '../domain/fechas.js';

// Antes de cualquier procesamiento (incluido un modelo de IA) se enmascara la clave temporal.
export function enmascararClave(texto: string): { texto: string; habiaClave: boolean } {
  const re = /((?:clave|contrase[nñ]a|c[oó]digo(?: de acceso| de verificaci[oó]n)?|token)\s*(?:temporal)?\s*[:=]?\s*)(\S{4,})/gi;
  let habiaClave = false;
  const limpio = texto.replace(re, (_m, pre) => { habiaClave = true; return `${pre}[CLAVE OCULTA]`; });
  return { texto: limpio, habiaClave };
}

export function extraerEnlaces(texto: string): string[] {
  return [...new Set(texto.match(/https?:\/\/[^\s<>"')]+/g) ?? [])];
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

export function extraer(texto: string, asunto: string) {
  const { texto: seguro, habiaClave } = enmascararClave(texto);
  const todo = `${asunto}\n${seguro}`;
  return {
    radicados: buscarRadicados(todo),
    enlaces: extraerEnlaces(seguro),
    vence: extraerVencimiento(seguro),
    fechaHora: extraerFechaHora(seguro),
    numeroSolicitud: todo.match(/solicitud\s+No\.?\s*(\d+)/i)?.[1] ?? null,
    claveRecibida: habiaClave,
  };
}
