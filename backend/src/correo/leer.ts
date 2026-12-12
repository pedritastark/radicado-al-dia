import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { simpleParser, type ParsedMail } from 'mailparser';
import { fechaCorreo } from '../domain/fechas.js';

// Correo tal como se lee. Vive solo en memoria durante el procesamiento: nunca se guarda.
export interface CorreoCrudo {
  idMensaje: string;
  remitente: string;
  destinatarios: string[];
  asunto: string;
  fecha: string; // ISO
  texto: string;
}

// Direcciones de correo que aparezcan en un texto o en una lista.
const direcciones = (v: unknown): string[] => JSON.stringify(v ?? '').toLowerCase().match(/[\w.+-]+@[\w.-]+\w/g) ?? [];

const destinatariosEml = (m: ParsedMail) =>
  direcciones([m.to, m.cc, m.headers.get('delivered-to')].map((x: any) => (Array.isArray(x) ? x.map((y) => y?.text ?? y) : x?.text ?? x)));

async function leerEml(ruta: string, nombre: string): Promise<CorreoCrudo> {
  const m = await simpleParser(readFileSync(ruta));
  const remitente = (m.from?.value?.[0]?.address ?? '').toLowerCase();
  if (!remitente) throw new Error('correo sin remitente'); // un archivo dañado no da error: sale vacío
  return {
    idMensaje: m.messageId ?? nombre,
    destinatarios: destinatariosEml(m),
    remitente,
    asunto: m.subject ?? '',
    fecha: (m.date ?? new Date()).toISOString(),
    texto: m.text ?? (typeof m.html === 'string' ? m.html.replace(/<[^>]+>/g, ' ') : ''),
  };
}

function leerJson(j: any, idRespaldo: string): CorreoCrudo {
  const cuando = j.date ?? j.fecha;
  const fecha = cuando ? fechaCorreo(String(cuando)) : new Date().toISOString();
  if (!fecha) throw new Error('fecha que no se entiende');
  return {
    idMensaje: String(j.id ?? j.idMensaje ?? idRespaldo),
    destinatarios: direcciones(j.to ?? j.para ?? j.destinatario ?? j.destinatarios),
    remitente: String(j.from ?? j.remitente ?? '').toLowerCase(),
    asunto: String(j.subject ?? j.asunto ?? ''),
    fecha,
    texto: String(j.text ?? j.body ?? j.cuerpo ?? ''),
  };
}

// Carpeta con .eml o .json (formato de los correos sintéticos del evento).
// En producción esto se reemplaza por Gmail API (gmail.readonly) o Microsoft Graph (Mail.Read).
// Un correo dañado se cuenta y se salta: no puede detener la lectura de los demás.
export async function leerCarpeta(carpeta: string): Promise<{ correos: CorreoCrudo[]; ilegibles: number }> {
  const correos: CorreoCrudo[] = [];
  let ilegibles = 0;
  if (!existsSync(carpeta)) return { correos, ilegibles };
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    const tipo = extname(nombre).toLowerCase();
    try {
      if (tipo === '.eml') correos.push(await leerEml(ruta, nombre));
      else if (tipo === '.json') {
        const datos = JSON.parse(readFileSync(ruta, 'utf8').replace(/^\uFEFF/, ''));
        for (const [i, j] of (Array.isArray(datos) ? datos : [datos]).entries()) {
          try { correos.push(leerJson(j, `${nombre}-${i}`)); } catch { ilegibles++; }
        }
      }
    } catch { ilegibles++; }
  }
  return { correos, ilegibles };
}
