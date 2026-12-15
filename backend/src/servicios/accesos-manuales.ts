import { config } from '../config.js';
import { db, ahora, nuevoId, registrar } from '../db/index.js';
import { fechaCorreo, fechaLarga, hoyBogota, normalizarFecha } from '../domain/fechas.js';
import { buscarRadicados, parsear } from '../domain/radicado.js';
import type { SistemaAcceso } from '../domain/tipos.js';
import { enlacePrincipal, enlacesDeTexto, limpiarEnlace, radicadosEnEnlaces } from '../correo/enlaces.js';
import { enmascararClave, extraerVencimiento } from '../correo/extraer.js';

// Enlaces de expediente que el abogado registra a mano: para quien no conecta su buzón, o cuando el despacho
// le respondió por otro medio. Idea tomada de VIGILO (MIT). Solo metadatos: radicado, enlace, fechas y sistema.
// La app no abre el enlace ni comprueba la clave: el acceso lo sigue dando el despacho.

export class AccesoInvalido extends Error {}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_TEXTO_PEGADO = 100_000;

export const sistemaDeEnlace = (url: string): SistemaAcceso =>
  /sharepoint|onedrive|1drv\.ms/i.test(url) ? 'onedrive' : /consejodeestado\.gov\.co/i.test(url) ? 'samai' : 'sgde';

export interface DatosAcceso {
  radicado: string;
  enlace: string;
  /** Hasta cuándo sirve, si el despacho lo dijo. null = sin fecha. */
  vence?: string | null;
  /** Día en que llegó el enlace. Sin valor: hoy. */
  recibido?: string | null;
}

/**
 * Guarda el enlace de un proceso que ya está en la cuenta. Si ese mismo enlace ya estaba, solo actualiza el
 * vencimiento. Devuelve el id del acceso. Lanza AccesoInvalido con un mensaje para mostrar.
 */
export function registrarAccesoManual(usuarioId: string, d: DatosAcceso): { id: string; nuevo: boolean } {
  const info = parsear(String(d.radicado ?? ''));
  if (!info) throw new AccesoInvalido('El radicado debe tener 23 dígitos');
  const proceso = db.prepare('SELECT despacho FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, info.radicado) as { despacho: string | null } | undefined;
  if (!proceso) throw new AccesoInvalido('Agregue primero el proceso');

  const crudo = String(d.enlace ?? '').trim();
  if (!/^https:\/\/\S+$/.test(crudo) || crudo.length > 2000) throw new AccesoInvalido('El enlace debe empezar por https://');
  const enlace = limpiarEnlace(crudo);
  if (!enlace) throw new AccesoInvalido('El enlace no es válido');

  const vence = d.vence || null;
  if (vence !== null && !FECHA.test(vence)) throw new AccesoInvalido('Fecha de vencimiento no válida');
  const hoy = hoyBogota();
  const recibido = d.recibido || hoy;
  if (!FECHA.test(recibido) || recibido > hoy) throw new AccesoInvalido('La fecha en que llegó el enlace debe ser de hoy o anterior');
  if (vence !== null && vence < recibido) throw new AccesoInvalido('El vencimiento no puede ser anterior al día en que llegó el enlace');
  // Con la hora exacta si llegó hoy: así un enlace nuevo cuenta como posterior a la solicitud de acceso de hoy.
  const enviado = recibido === hoy ? ahora() : new Date(`${recibido}T12:00:00-05:00`).toISOString();

  const previo = db.prepare('SELECT id FROM accesos WHERE usuario_id = ? AND radicado = ? AND enlace = ?').get(usuarioId, info.radicado, enlace) as { id: string } | undefined;
  if (previo) {
    db.prepare('UPDATE accesos SET vence = ? WHERE id = ?').run(vence, previo.id);
    registrar(usuarioId, 'acceso_manual_actualizado', { radicado: info.radicado });
    return { id: previo.id, nuevo: false };
  }
  const id = nuevoId();
  db.prepare(`INSERT INTO accesos (id, usuario_id, radicado, sistema, despacho, codigo_despacho, enviado, vence, enlace, asociacion, id_mensaje)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, usuarioId, info.radicado, sistemaDeEnlace(enlace), proceso.despacho, info.codigoDespacho, enviado, vence, enlace, 'confirmada', `manual-${id}`);
  registrar(usuarioId, 'acceso_manual', { radicado: info.radicado });
  return { id, nuevo: true };
}

/** Solo se borran los que registró el propio abogado: los del buzón se vuelven a leer en cada revisión. */
export function borrarAccesoManual(usuarioId: string, id: string): boolean {
  const r = db.prepare("DELETE FROM accesos WHERE id = ? AND usuario_id = ? AND id_mensaje LIKE 'manual-%'").run(id, usuarioId);
  if (r.changes) registrar(usuarioId, 'acceso_manual_borrado', { id });
  return r.changes > 0;
}

export interface LecturaCorreo {
  radicados: string[];
  enlace: string | null;
  /** Otros enlaces del correo, por si el principal no es el del expediente. */
  otrosEnlaces: string[];
  vence: string | null;
  recibido: string | null;
  remitente: { correo: string; oficial: boolean } | null;
  claveRecibida: boolean;
  avisos: string[];
}

const esOficial = (correo: string) => {
  const dominio = correo.split('@')[1] ?? '';
  return config.correo.dominiosOficiales.some((d) => dominio === d || dominio.endsWith('.' + d));
};

/**
 * Lee el correo que el abogado pegó para llenar el formulario: radicado, enlace, vencimiento, fecha y remitente.
 * No guarda nada: el texto se descarta al responder. La clave temporal se oculta antes de leerlo.
 */
export function leerCorreoPegado(texto: string): LecturaCorreo {
  const { texto: seguro, habiaClave } = enmascararClave(texto);
  // Los enlaces salen del texto original: ocultar la clave podría cortar un enlace que trae "token=" adentro.
  const enlaces = enlacesDeTexto(texto);
  const radicados = [...new Set([...buscarRadicados(seguro), ...radicadosEnEnlaces(enlaces)])];
  const delExpediente = enlaces.find((e) => /sharepoint|onedrive|1drv\.ms|sgde|expediente/i.test(e.url))?.url;
  const enlace = delExpediente ?? enlacePrincipal(enlaces);

  const lineaDe = seguro.match(/^\s*(?:de|from|remitente)\s*:\s*(.+)$/im)?.[1] ?? '';
  const correoDe = lineaDe.toLowerCase().match(/[\w.+-]+@[\w.-]+\w/)?.[0] ?? null;
  const lineaFecha = seguro.match(/^\s*(?:fecha|date|enviado(?: el)?|sent)\s*:\s*(.+)$/im)?.[1]?.trim() ?? '';
  const fecha = lineaFecha ? (fechaLarga(lineaFecha) ?? fechaCorreo(lineaFecha) ?? normalizarFecha(lineaFecha)) : null;
  const recibido = fecha ? fecha.slice(0, 10) : null;

  const avisos: string[] = [];
  if (!correoDe) avisos.push('No vimos quién envió el correo: confirma que venga del despacho antes de abrir el enlace.');
  else if (!esOficial(correoDe)) avisos.push(`El correo viene de ${correoDe.split('@')[1]}, que no es un dominio oficial de la Rama Judicial. Confírmalo con el despacho antes de abrir el enlace.`);
  if (!enlace) avisos.push('No encontramos un enlace en el texto: pégalo en el campo del enlace.');
  if (radicados.length > 1) avisos.push('El correo nombra varios radicados: elige a cuál corresponde el enlace.');
  if (!radicados.length) avisos.push('El correo no trae el radicado: elige el proceso.');

  return {
    radicados,
    enlace,
    otrosEnlaces: enlaces.map((e) => e.url).filter((u) => u !== enlace).slice(0, 5),
    vence: extraerVencimiento(seguro),
    recibido: recibido && recibido <= hoyBogota() ? recibido : null,
    remitente: correoDe ? { correo: correoDe, oficial: esOficial(correoDe) } : null,
    claveRecibida: habiaClave,
    avisos,
  };
}
