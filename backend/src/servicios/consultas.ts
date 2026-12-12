import { config } from '../config.js';
import { db } from '../db/index.js';
import { estadoAcceso } from '../domain/accesos.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import type { Acceso, Audiencia, Evento, FilaCobertura, Solicitud } from '../domain/tipos.js';

// Lecturas que consume el frontend. Todo sale de la base: la pantalla no depende de que una fuente responda.

export function eventos(usuarioId: string, f: { soloNoVistos?: boolean; radicado?: string; limite?: number } = {}): Evento[] {
  const filas = db.prepare(`SELECT * FROM eventos WHERE usuario_id = ?
      ${f.soloNoVistos ? 'AND visto = 0' : ''} ${f.radicado ? 'AND radicado = @rad' : ''}
      ORDER BY fecha DESC, creado DESC LIMIT ${Number(f.limite ?? 200)}`)
    .all(usuarioId, ...(f.radicado ? [{ rad: f.radicado }] : [])) as any[];
  return filas.map((e) => ({
    id: e.id, radicado: e.radicado, fuente: e.fuente, categoria: e.categoria, titulo: e.titulo,
    fecha: e.fecha, urlFuente: e.url_fuente, destacado: Boolean(e.destacado),
    notificadoAUsted: Boolean(e.notificado_a_usted),
    terminoRegistrado: e.termino_registrado ? JSON.parse(e.termino_registrado) : null, visto: Boolean(e.visto),
  }));
}

export function accesos(usuarioId: string, radicado?: string): Acceso[] {
  const hoy = hoyBogota();
  const filas = db.prepare(`SELECT * FROM accesos WHERE usuario_id = ? ${radicado ? 'AND radicado = ?' : ''} ORDER BY COALESCE(vence, '9999') ASC`)
    .all(usuarioId, ...(radicado ? [radicado] : [])) as any[];
  return filas.map((a) => ({
    id: a.id, radicado: a.radicado, sistema: a.sistema, despacho: a.despacho, codigoDespacho: a.codigo_despacho,
    remitenteDominio: a.remitente_dominio, remitenteVerificado: Boolean(a.remitente_verificado), enviado: a.enviado,
    vence: a.vence, enlace: a.enlace, claveRecibida: Boolean(a.clave_recibida), asociacion: a.asociacion,
    estado: estadoAcceso(a.vence, hoy, config.accesos.diasAviso),
  }));
}

// Procesos sin ningún correo de acceso: estado "sin_acceso" (no aplica a SAMAI con acceso por ventanilla).
export function procesosSinAcceso(usuarioId: string): string[] {
  return (db.prepare(`SELECT p.radicado FROM procesos p WHERE p.usuario_id = ? AND p.confirmado = 1
      AND NOT EXISTS (SELECT 1 FROM accesos a WHERE a.usuario_id = p.usuario_id AND a.radicado = p.radicado)`)
    .all(usuarioId) as any[]).map((r) => r.radicado);
}

export function solicitudes(usuarioId: string, radicado?: string): Solicitud[] {
  return (db.prepare(`SELECT * FROM solicitudes WHERE usuario_id = ? ${radicado ? 'AND radicado = ?' : ''} ORDER BY actualizado DESC`)
    .all(usuarioId, ...(radicado ? [radicado] : [])) as any[])
    .map((s) => ({ id: s.id, radicado: s.radicado, numero: s.numero, etapa: s.etapa, fechas: JSON.parse(s.fechas), fuente: s.fuente,
      inferida: s.fuente === 'samai' && s.etapa === 'tramitada' }));
}

export function agenda(usuarioId: string, dias = 60, radicado?: string): Audiencia[] {
  const desde = hoyBogota();
  const hasta = sumarDias(desde, dias);
  return (db.prepare(`SELECT * FROM audiencias WHERE usuario_id = ? AND substr(fecha_hora,1,10) BETWEEN ? AND ?
      ${radicado ? 'AND radicado = ?' : ''} ORDER BY fecha_hora`)
    .all(usuarioId, desde, hasta, ...(radicado ? [radicado] : [])) as any[])
    .map((a) => ({ id: a.id, radicado: a.radicado, fechaHora: a.fecha_hora, tipo: a.tipo, enlace: a.enlace, fuente: a.fuente }));
}

export function cobertura(usuarioId: string, dia = hoyBogota()): FilaCobertura[] {
  return (db.prepare('SELECT radicado, fuente, dia, estado, detalle FROM cobertura WHERE usuario_id = ? AND dia = ? ORDER BY radicado, fuente')
    .all(usuarioId, dia) as any[]);
}

export function ultimaCorrida(usuarioId: string) {
  return db.prepare('SELECT modo, inicio, fin, estado FROM corridas WHERE usuario_id = ? ORDER BY inicio DESC LIMIT 1').get(usuarioId) ?? null;
}
