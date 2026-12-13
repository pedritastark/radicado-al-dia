import { config } from '../config.js';
import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { diaBogota, hoyBogota, sumarDias } from '../domain/fechas.js';
import type { CategoriaEvento } from '../domain/tipos.js';
import { leerCarpeta, type CorreoCrudo } from './leer.js';
import { verificarRemitente } from './verificar.js';
import { clasificarCorreo, type TipoCorreo } from './clasificar.js';
import { extraer } from './extraer.js';
import { enlaceNotificacion, enlacePrincipal, enlaceSala } from './enlaces.js';
import { datosOriginales } from './reenvio.js';
import { asegurarProceso } from '../servicios/procesos.js';
import { guardarAudiencia, guardarEvento } from '../servicios/novedades.js';

export interface ResumenCorreos {
  leidos: number;
  sinDestinatario: number; // no dicen a quién van dirigidos: no se asignan a nadie
  ilegibles: number; // dañados: se saltan y se avisa, sin detener la revisión
  oficiales: number;
  bloqueados: { idMensaje: string; dominio: string; asunto: string }[];
  porTipo: Partial<Record<TipoCorreo, number>>;
  enlacesTotales: number;
  enlacesAsociados: number;
}

// Pipeline del buzón: filtrar → verificar → clasificar → extraer → guardar metadatos → descartar el cuerpo.
export async function procesarBuzon(usuarioId: string): Promise<ResumenCorreos> {
  // La carpeta puede tener correos de varios abogados: cada uno solo ve los dirigidos a su dirección.
  const { correo } = db.prepare('SELECT correo FROM usuarios WHERE id = ?').get(usuarioId) as { correo: string };
  const { correos: todos, ilegibles } = await leerCarpeta(config.correo.carpeta);
  const correos = todos.filter((c) => c.destinatarios.includes(correo));
  // Los acuses se rehacen en cada corrida, porque se vuelve a leer todo el buzón.
  db.prepare("DELETE FROM solicitudes WHERE usuario_id = ? AND fuente = 'correo'").run(usuarioId);
  const r: ResumenCorreos = { leidos: correos.length, sinDestinatario: todos.filter((c) => !c.destinatarios.length).length, ilegibles, oficiales: 0, bloqueados: [], porTipo: {}, enlacesTotales: 0, enlacesAsociados: 0 };

  for (const c of correos) {
    try { await procesarCorreo(usuarioId, c, r); } catch { r.ilegibles++; }
  }
  registrar(usuarioId, 'procesar_buzon', { leidos: r.leidos, oficiales: r.oficiales, bloqueados: r.bloqueados.length, ilegibles: r.ilegibles });
  return r;
}

async function procesarCorreo(usuarioId: string, c: CorreoCrudo, r: ResumenCorreos) {
  const v = await verificarRemitente(c.remitente);
  if (!v.oficial) {
    // No se abre: ni adjuntos ni enlaces. Solo se registra que se bloqueó.
    r.bloqueados.push({ idMensaje: c.idMensaje, dominio: v.dominio, asunto: c.asunto.slice(0, 80) });
    return;
  }
  r.oficiales++;
  const original = datosOriginales(c);
  const tipo = clasificarCorreo({ ...c, ...original });
  r.porTipo[tipo] = (r.porTipo[tipo] ?? 0) + 1;
  const x = extraer(c);
  const enlace = enlacePrincipal(c.enlaces);
  const radicado = x.radicados[0] ?? null;
  if (radicado) asegurarProceso(usuarioId, radicado, 'correo');

  if (tipo === 'expediente_sgde' || tipo === 'expediente_onedrive' || tipo === 'acceso_samai') {
    r.enlacesTotales++;
    const info = radicado ? parsear(radicado) : null;
    const asociacion = !radicado ? 'sin_radicado'
      : v.codigoDespacho && info && v.codigoDespacho !== info.codigoDespacho ? 'revisar' : 'confirmada';
    if (asociacion === 'confirmada') r.enlacesAsociados++;
    db.prepare(`INSERT OR IGNORE INTO accesos (id, usuario_id, radicado, sistema, despacho, codigo_despacho, remitente_dominio,
      remitente_verificado, enviado, vence, enlace, clave_recibida, asociacion, id_mensaje)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      nuevoId(), usuarioId, radicado,
      tipo === 'expediente_onedrive' ? 'onedrive' : tipo === 'acceso_samai' ? 'samai' : 'sgde',
      v.despacho, v.codigoDespacho ?? info?.codigoDespacho ?? null, v.dominio, v.enDirectorio ? 1 : 0,
      c.fecha, x.vence, enlace, x.claveRecibida ? 1 : 0, asociacion, c.idMensaje,
    );
    if (radicado) novedadDeCorreo(usuarioId, radicado, c, 'Expediente compartido', 'otro', enlace);
  } else if (tipo === 'citacion_audiencia' && radicado) {
    const sala = enlaceSala(c.enlaces);
    // Sin fecha y hora claras no va a la agenda, pero el aviso no se pierde.
    if (x.fechaHora) guardarAudiencia(usuarioId, { radicado, fechaHora: x.fechaHora, tipo: tipoAudiencia(c.asunto), enlace: sala, fuente: 'correo', idExterno: c.idMensaje });
    novedadDeCorreo(usuarioId, radicado, c, 'Citación a audiencia', 'audiencia', sala ?? enlaceNotificacion(c.enlaces, radicado));
  } else if (tipo === 'acuse_memorial' && radicado) {
    db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, actualizado)
      VALUES (?,?,?,?,?,?,?,?)`).run(nuevoId(), usuarioId, radicado, x.numeroSolicitud, 'recibida',
      JSON.stringify({ recibida: diaBogota(c.fecha) }), 'correo', ahora());
  } else if (radicado && tipo.startsWith('notificacion')) {
    guardarEvento(usuarioId, {
      radicado, fuente: 'correo', idExterno: x.numeroNotificacion ? `${radicado}#${x.numeroNotificacion}` : c.idMensaje,
      tipo: tituloNotificacion(tipo, original.asunto, x.actoNotificado),
      fecha: diaBogota(original.fecha), urlFuente: enlaceNotificacion(c.enlaces, radicado), forzarCategoria: 'estado_notificacion',
      notificadoAUsted: true,
    });
  }
  // El cuerpo (c.texto) se descarta aquí: no se guarda en ninguna tabla.
}

// Lo que llegó hace más de 7 días entra como visto, igual que el historial de las demás fuentes.
function novedadDeCorreo(usuarioId: string, radicado: string, c: CorreoCrudo, tipo: string, forzarCategoria: CategoriaEvento, enlace: string | null) {
  const fecha = diaBogota(c.fecha);
  guardarEvento(usuarioId, {
    radicado, fuente: 'correo', idExterno: c.idMensaje, tipo, fecha, urlFuente: enlace, forzarCategoria,
    notificadoAUsted: true, visto: fecha < sumarDias(hoyBogota(), -7),
  });
}

// Los asuntos pueden traer nombres de las partes: se guarda solo el tipo reconocido, nunca el asunto.
const AUDIENCIAS: [RegExp, string][] = [
  [/inicial/i, 'Audiencia inicial'],
  [/instrucci[oó]n y juzgamiento/i, 'Audiencia de instrucción y juzgamiento'],
  [/pruebas/i, 'Audiencia de pruebas'],
  [/conciliaci[oó]n/i, 'Audiencia de conciliación'],
  [/alegaciones/i, 'Audiencia de alegaciones'],
  [/medidas? cautelar/i, 'Audiencia de medida cautelar'],
  [/remate/i, 'Audiencia de remate'],
];
const tipoAudiencia = (asunto: string) => AUDIENCIAS.find(([re]) => re.test(asunto))?.[1] ?? 'Audiencia';
// SIUGJ está fuera del alcance del reto: su notificación se muestra como un correo del despacho, sin nombrar el sistema.
const SISTEMAS: Partial<Record<TipoCorreo, string>> = { notificacion_samai: 'SAMAI', notificacion_tyba: 'Justicia XXI', notificacion_despacho: 'despacho' };
const ACTO = /\b(auto|sentencia|providencia|fallo|estado|traslado)\b/i;
function tituloNotificacion(tipo: TipoCorreo, asunto: string, actoNotificado: string) {
  const sistema = SISTEMAS[tipo];
  const que = (asunto.match(ACTO) ?? actoNotificado.match(ACTO))?.[0].toLowerCase();
  return `Notificación${que ? ` de ${que}` : ''} por correo${sistema ? ` (${sistema})` : ''}`;
}
