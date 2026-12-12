import { config } from '../config.js';
import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { parsear } from '../domain/radicado.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import type { CategoriaEvento } from '../domain/tipos.js';
import { leerCarpeta, type CorreoCrudo } from './leer.js';
import { verificarRemitente } from './verificar.js';
import { clasificarCorreo, type TipoCorreo } from './clasificar.js';
import { extraer } from './extraer.js';
import { asegurarProceso } from '../servicios/procesos.js';
import { guardarEvento } from '../servicios/novedades.js';

export interface ResumenCorreos {
  leidos: number;
  sinDestinatario: number; // no dicen a quién van dirigidos: no se asignan a nadie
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
  const todos = await leerCarpeta(config.correo.carpeta);
  const correos = todos.filter((c) => c.destinatarios.includes(correo));
  // Los acuses se rehacen en cada corrida, porque se vuelve a leer todo el buzón.
  db.prepare("DELETE FROM solicitudes WHERE usuario_id = ? AND fuente = 'correo'").run(usuarioId);
  const r: ResumenCorreos = { leidos: correos.length, sinDestinatario: todos.filter((c) => !c.destinatarios.length).length, oficiales: 0, bloqueados: [], porTipo: {}, enlacesTotales: 0, enlacesAsociados: 0 };

  for (const c of correos) {
    const v = await verificarRemitente(c.remitente);
    if (!v.oficial) {
      // No se abre: ni adjuntos ni enlaces. Solo se registra que se bloqueó.
      r.bloqueados.push({ idMensaje: c.idMensaje, dominio: v.dominio, asunto: c.asunto.slice(0, 80) });
      continue;
    }
    r.oficiales++;
    const tipo = clasificarCorreo(c);
    r.porTipo[tipo] = (r.porTipo[tipo] ?? 0) + 1;
    const x = extraer(c.texto, c.asunto);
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
        c.fecha, x.vence, x.enlaces[0] ?? null, x.claveRecibida ? 1 : 0, asociacion, c.idMensaje,
      );
      if (radicado) novedadDeCorreo(usuarioId, radicado, c, 'Expediente compartido', 'otro', x.enlaces[0]);
    } else if (tipo === 'citacion_audiencia' && radicado && x.fechaHora) {
      db.prepare(`INSERT OR IGNORE INTO audiencias (id, usuario_id, radicado, fecha_hora, tipo, enlace, fuente, id_externo)
        VALUES (?,?,?,?,?,?,?,?)`).run(nuevoId(), usuarioId, radicado, x.fechaHora, tipoAudiencia(c.asunto),
        x.enlaces[0] ?? null, 'correo', c.idMensaje);
      novedadDeCorreo(usuarioId, radicado, c, 'Citación a audiencia', 'audiencia', x.enlaces[0]);
    } else if (tipo === 'acuse_memorial' && radicado) {
      db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, actualizado)
        VALUES (?,?,?,?,?,?,?,?)`).run(nuevoId(), usuarioId, radicado, x.numeroSolicitud, 'recibida',
        JSON.stringify({ recibida: c.fecha.slice(0, 10) }), 'correo', ahora());
    } else if (radicado && tipo.startsWith('notificacion')) {
      guardarEvento(usuarioId, {
        radicado, fuente: 'correo', idExterno: c.idMensaje, tipo: tituloNotificacion(tipo, c),
        fecha: c.fecha.slice(0, 10), urlFuente: x.enlaces[0] ?? null, forzarCategoria: 'estado_notificacion',
        notificadoAUsted: true,
      });
    }
    // El cuerpo (c.texto) se descarta aquí: no se guarda en ninguna tabla.
  }
  registrar(usuarioId, 'procesar_buzon', { leidos: r.leidos, oficiales: r.oficiales, bloqueados: r.bloqueados.length });
  return r;
}

// Lo que llegó hace más de 7 días entra como visto, igual que el historial de las demás fuentes.
function novedadDeCorreo(usuarioId: string, radicado: string, c: CorreoCrudo, tipo: string, forzarCategoria: CategoriaEvento, enlace?: string) {
  const fecha = c.fecha.slice(0, 10);
  guardarEvento(usuarioId, {
    radicado, fuente: 'correo', idExterno: c.idMensaje, tipo, fecha, urlFuente: enlace ?? null, forzarCategoria,
    notificadoAUsted: true, visto: fecha < sumarDias(hoyBogota(), -7),
  });
}

// Los asuntos pueden traer nombres de las partes: se guarda solo el tipo reconocido, nunca el asunto.
function tipoAudiencia(asunto: string) {
  const t = asunto.match(/inicial|pruebas|instrucci[oó]n y juzgamiento|conciliaci[oó]n|alegaciones|medidas? cautelar(?:es)?|remate/i)?.[0].toLowerCase();
  return t ? `Audiencia: ${t}` : 'Audiencia';
}
function tituloNotificacion(tipo: TipoCorreo, c: CorreoCrudo) {
  const sistema = tipo === 'notificacion_siugj' ? 'SIUGJ' : tipo === 'notificacion_samai' ? 'SAMAI' : 'Justicia XXI';
  const que = c.asunto.match(/\b(auto|sentencia|providencia|fallo|estado|traslado)\b/i)?.[0].toLowerCase();
  return `Notificación${que ? ` de ${que}` : ''} por correo (${sistema})`;
}
