import { config } from '../config.js';
import { db } from '../db/index.js';
import { estadoAcceso } from '../domain/accesos.js';
import { esReservado, TITULO_RESERVA } from '../domain/bandeja.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import { nombreDespacho } from '../domain/texto.js';
import type { Acceso, Audiencia, Evento, FilaCobertura, Solicitud } from '../domain/tipos.js';

// Lecturas que consume el frontend. Todo sale de la base: la pantalla no depende de que una fuente responda.
// Solo se leen registros de los procesos del usuario, y de los reservados no sale el detalle.
const desde = (tabla: string) => `SELECT t.*, p.despacho AS p_despacho, p.reservado AS p_reservado FROM ${tabla} t
  JOIN procesos p ON p.usuario_id = t.usuario_id AND p.radicado = t.radicado WHERE t.usuario_id = ?`;
const conReserva = (f: any) => esReservado({ radicado: f.radicado, despacho: f.p_despacho, reservado: Boolean(f.p_reservado) });

export function eventos(usuarioId: string, f: { soloNoVistos?: boolean; radicado?: string; limite?: number } = {}): Evento[] {
  const filas = db.prepare(`${desde('eventos')}
      ${f.soloNoVistos ? 'AND t.visto = 0' : ''} ${f.radicado ? 'AND t.radicado = @rad' : ''}
      ORDER BY t.fecha DESC, t.creado DESC LIMIT ${Number(f.limite ?? 200)}`)
    .all(usuarioId, ...(f.radicado ? [{ rad: f.radicado }] : [])) as any[];
  return filas.map((e) => ({
    id: e.id, radicado: e.radicado, fuente: e.fuente, categoria: e.categoria, titulo: e.titulo,
    fecha: e.fecha, urlFuente: e.url_fuente, destacado: Boolean(e.destacado),
    notificadoAUsted: Boolean(e.notificado_a_usted),
    terminoRegistrado: e.termino_registrado ? JSON.parse(e.termino_registrado) : null, visto: Boolean(e.visto),
    ...(conReserva(e) && { titulo: TITULO_RESERVA, categoria: 'otro' as const, terminoRegistrado: null, urlFuente: e.fuente === 'correo' ? null : e.url_fuente }),
  }));
}

export function accesos(usuarioId: string, radicado?: string): Acceso[] {
  const hoy = hoyBogota();
  const filas = db.prepare(`SELECT * FROM accesos WHERE usuario_id = ? ${radicado ? 'AND radicado = ?' : ''} ORDER BY COALESCE(vence, '9999') ASC`)
    .all(usuarioId, ...(radicado ? [radicado] : [])) as any[];
  return filas.map((a) => ({
    id: a.id, radicado: a.radicado, sistema: a.sistema, despacho: a.despacho && nombreDespacho(a.despacho), codigoDespacho: a.codigo_despacho,
    remitenteDominio: a.remitente_dominio, remitenteVerificado: Boolean(a.remitente_verificado), enviado: a.enviado,
    vence: a.vence, enlace: a.enlace, claveRecibida: Boolean(a.clave_recibida), asociacion: a.asociacion,
    estado: estadoAcceso(a.vence, hoy, config.accesos.diasAviso),
    manual: String(a.id_mensaje).startsWith('manual-'),
  }));
}

// Procesos sin ningún correo de acceso: estado "sin_acceso" (no aplica a SAMAI con acceso por ventanilla).
export function procesosSinAcceso(usuarioId: string): string[] {
  return (db.prepare(`SELECT p.radicado FROM procesos p WHERE p.usuario_id = ? AND p.confirmado = 1
      AND NOT EXISTS (SELECT 1 FROM accesos a WHERE a.usuario_id = p.usuario_id AND a.radicado = p.radicado)`)
    .all(usuarioId) as any[]).map((r) => r.radicado);
}

export function solicitudes(usuarioId: string, radicado?: string): Solicitud[] {
  return (db.prepare(`${desde('solicitudes')} ${radicado ? 'AND t.radicado = ?' : ''} ORDER BY t.actualizado DESC`)
    .all(usuarioId, ...(radicado ? [radicado] : [])) as any[])
    .filter((s) => !conReserva(s))
    .map((s) => ({ id: s.id, radicado: s.radicado, numero: s.numero, etapa: s.etapa, fechas: JSON.parse(s.fechas), fuente: s.fuente,
      inferida: s.fuente === 'samai' && s.etapa === 'tramitada', idOrigen: s.id_origen ?? null }));
}

export function agenda(usuarioId: string, dias = 60, radicado?: string): Audiencia[] {
  const hoy = hoyBogota();
  return (db.prepare(`${desde('audiencias')} AND substr(t.fecha_hora,1,10) BETWEEN ? AND ?
      ${radicado ? 'AND t.radicado = ?' : ''} ORDER BY t.fecha_hora`)
    .all(usuarioId, hoy, sumarDias(hoy, dias), ...(radicado ? [radicado] : [])) as any[])
    .map((a) => ({ id: a.id, radicado: a.radicado, fechaHora: a.fecha_hora, fuente: a.fuente,
      ...(conReserva(a) ? { tipo: 'Audiencia', enlace: null } : { tipo: a.tipo, enlace: a.enlace, lugar: a.lugar ?? null }) }));
}

export function cobertura(usuarioId: string, dia = hoyBogota()): FilaCobertura[] {
  return (db.prepare('SELECT radicado, fuente, dia, estado, detalle FROM cobertura WHERE usuario_id = ? AND dia = ? ORDER BY radicado, fuente')
    .all(usuarioId, dia) as any[]);
}

// Última revisión completa que terminó, con lo que no se pudo leer en ella.
export function ultimaTerminada(usuarioId: string): { fin: string; resumen: any } | null {
  const c = db.prepare("SELECT fin, resumen FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND modo != 'agregar' ORDER BY inicio DESC LIMIT 1").get(usuarioId) as any;
  return c ? { fin: c.fin, resumen: JSON.parse(c.resumen) } : null;
}

export function ultimaCorrida(usuarioId: string) {
  return db.prepare('SELECT modo, inicio, fin, estado FROM corridas WHERE usuario_id = ? ORDER BY inicio DESC LIMIT 1').get(usuarioId) ?? null;
}
