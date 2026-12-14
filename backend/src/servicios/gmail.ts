import { config } from '../config.js';
import { db, registrar } from '../db/index.js';
import { esReservado } from '../domain/bandeja.js';
import { buzonDe, cifradoDisponible, enlaceGmail, gmailConfigurado, tokenVigente } from '../correo/gmail.js';
import { leyendoBuzon, procesarBuzon, type ResumenCorreos } from '../correo/procesar.js';
import { armarBorradores, destinatario, type BorradorRespuesta, type TipoMensaje } from '../correo/respuestas.js';
import type { ModeloJson } from '../connectors/claude.js';

// Gmail de solo lectura: estado de la conexión, "Buscar ahora" y respuestas de trámite de cada correo.

export function estadoGmail(usuarioId: string) {
  const b = buzonDe(usuarioId);
  const automatico = Boolean(b?.renovacion_cifrada);
  return {
    disponible: gmailConfigurado(),
    automaticoDisponible: gmailConfigurado() && cifradoDisponible(),
    // Sin revisión automática, la conexión dura lo que el token en memoria (una hora).
    conectado: Boolean(b && (automatico || tokenVigente(usuarioId))),
    correo: b?.correo ?? null,
    automatico,
    ultimaLectura: b?.ultima_lectura ?? null,
    leyendo: leyendoBuzon(usuarioId),
  };
}

/** Lee el buzón (carpeta y Gmail) por la misma tubería de la corrida. Los errores de Gmail quedan en el resumen. */
export async function buscarAhora(usuarioId: string, modelo?: ModeloJson | null): Promise<ResumenCorreos> {
  const r = await procesarBuzon(usuarioId, { gmail: 'ahora', ...(modelo !== undefined && { modelo }) });
  registrar(usuarioId, 'gmail_buscar', { estado: r.gmail?.estado ?? null, leidos: r.gmail?.leidos ?? 0, conIa: r.leidosConIa ?? 0 });
  return r;
}

/** En segundo plano, para no hacer esperar a la pantalla (puede leer con IA varios correos). */
export function iniciarBusqueda(usuarioId: string) {
  buscarAhora(usuarioId).catch((e) => console.error('Buscar en Gmail:', e instanceof Error ? e.message : 'error'));
}

interface FilaMensaje {
  id_mensaje: string; origen: string; radicado: string; id_evento: string | null; remitente: string | null; tipo: TipoMensaje;
  fecha: string; audiencia: string | null; con_sala: number; despacho: string | null; reservado: number; correo_despacho: string | null;
}
export interface RespuestaCorreo { enGmail: string | null; borradores: BorradorRespuesta[] }

const automaticos = () => [config.correo.remitenteSamai, config.correo.remitenteSiugj];

function respuestaDe(f: FilaMensaje, u: { correo: string; nombre: string | null }, cuenta: string | null): RespuestaCorreo | null {
  // Reserva: sin detalle ni borradores.
  if (esReservado({ radicado: f.radicado, despacho: f.despacho, reservado: Boolean(f.reservado) })) return null;
  const para = destinatario(f.remitente, f.correo_despacho, config.correo.dominiosOficiales, automaticos());
  const borradores = armarBorradores(
    { tipo: f.tipo, radicado: f.radicado, fecha: f.fecha, audiencia: f.audiencia, conSala: Boolean(f.con_sala) },
    { despacho: f.despacho, nombre: u.nombre, correo: u.correo },
    para, f.origen === 'gmail' ? cuenta : null,
  );
  const enGmail = f.origen === 'gmail' ? enlaceGmail(f.id_mensaje) : null;
  return borradores.length || enGmail ? { enGmail, borradores } : null;
}

const filasMensajes = (usuarioId: string, idMensaje?: string) =>
  db.prepare(`SELECT m.*, p.despacho, p.reservado, p.correo_despacho FROM mensajes_correo m
    JOIN procesos p ON p.usuario_id = m.usuario_id AND p.radicado = m.radicado
    WHERE m.usuario_id = ? ${idMensaje ? 'AND m.id_mensaje = ?' : ''}`).all(usuarioId, ...(idMensaje ? [idMensaje] : [])) as FilaMensaje[];
const usuario = (usuarioId: string) => db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as { correo: string; nombre: string | null };

/** GET /api/gmail/borradores?mensaje=<id>. null si el correo no es de este usuario o no admite respuesta. */
export function borradoresDeMensaje(usuarioId: string, idMensaje: string): RespuestaCorreo | null {
  const f = filasMensajes(usuarioId, idMensaje)[0];
  if (!f) return null;
  registrar(usuarioId, 'borrador_respuesta', { radicado: f.radicado });
  return respuestaDe(f, usuario(usuarioId), buzonDe(usuarioId)?.correo ?? null);
}

/** Para la bandeja: clave `${radicado}|${id_externo}` del evento de correo → enlace a Gmail y borradores. */
export function respuestasPorEvento(usuarioId: string): Map<string, RespuestaCorreo> {
  const u = usuario(usuarioId);
  const cuenta = buzonDe(usuarioId)?.correo ?? null;
  const mapa = new Map<string, RespuestaCorreo>();
  for (const f of filasMensajes(usuarioId)) {
    if (!f.id_evento) continue;
    const r = respuestaDe(f, u, cuenta);
    if (r) mapa.set(`${f.radicado}|${f.id_evento}`, r);
  }
  return mapa;
}

/** El campo `respuestaCorreo` de una novedad: el primer evento de correo del grupo que tenga respuesta. */
export function respuestaDeNovedad(mapa: Map<string, RespuestaCorreo>, grupo: { fuente: string; radicado: string; id_externo: string }[]) {
  for (const x of grupo) {
    const r = x.fuente === 'correo' ? mapa.get(`${x.radicado}|${x.id_externo}`) : undefined;
    if (r) return { respuestaCorreo: r };
  }
  return {};
}
