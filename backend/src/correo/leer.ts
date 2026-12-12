import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { simpleParser, type ParsedMail } from 'mailparser';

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

// Carpeta con .eml o .json (formato de los correos sintéticos del evento).
// En producción esto se reemplaza por Gmail API (gmail.readonly) o Microsoft Graph (Mail.Read).
export async function leerCarpeta(carpeta: string): Promise<CorreoCrudo[]> {
  if (!existsSync(carpeta)) return [];
  const salida: CorreoCrudo[] = [];
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    if (extname(nombre) === '.eml') {
      const m = await simpleParser(readFileSync(ruta));
      salida.push({
        idMensaje: m.messageId ?? nombre,
        destinatarios: destinatariosEml(m),
        remitente: (m.from?.value?.[0]?.address ?? '').toLowerCase(),
        asunto: m.subject ?? '',
        fecha: (m.date ?? new Date()).toISOString(),
        texto: m.text ?? (typeof m.html === 'string' ? m.html.replace(/<[^>]+>/g, ' ') : ''),
      });
    } else if (extname(nombre) === '.json') {
      const lista = JSON.parse(readFileSync(ruta, 'utf8'));
      for (const j of Array.isArray(lista) ? lista : [lista]) {
        salida.push({
          idMensaje: String(j.id ?? j.idMensaje ?? `${nombre}-${salida.length}`),
          destinatarios: direcciones(j.to ?? j.para ?? j.destinatario ?? j.destinatarios),
          remitente: String(j.from ?? j.remitente ?? '').toLowerCase(),
          asunto: String(j.subject ?? j.asunto ?? ''),
          fecha: String(j.date ?? j.fecha ?? new Date().toISOString()),
          texto: String(j.text ?? j.body ?? j.cuerpo ?? ''),
        });
      }
    }
  }
  return salida;
}
