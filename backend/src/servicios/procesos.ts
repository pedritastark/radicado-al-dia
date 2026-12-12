import { db, ahora } from '../db/index.js';
import { parsear, jurisdiccion } from '../domain/radicado.js';
import type { OrigenProceso, Proceso } from '../domain/tipos.js';
import { esReservado } from '../domain/bandeja.js';
import { enFrase, nombreDespacho } from '../domain/texto.js';
import type { DatosProceso } from '../connectors/tipos.js';
import { config } from '../config.js';
import { correoDelDespacho } from '../connectors/croma/apoyo.js';

export function filaAProceso(f: any): Proceso {
  return {
    radicado: f.radicado,
    jurisdiccion: f.jurisdiccion,
    despacho: f.despacho && nombreDespacho(f.despacho),
    codigoDespacho: f.codigo_despacho,
    clase: f.clase && enFrase(f.clase),
    reservado: Boolean(f.reservado),
    origenes: JSON.parse(f.origenes),
    confirmado: Boolean(f.confirmado),
    ultimaActuacion: f.ultima_actuacion,
    urlFuente: f.url_fuente,
    urlExpediente: f.url_expediente,
  };
}

// "reservado" es lo que dijo la fuente. Para mostrar se aplica la regla completa, que además quita la clase.
export const paraMostrar = (p: Proceso): Proceso => (esReservado(p) ? { ...p, reservado: true, clase: null } : p);

// Agrega el proceso si no existe y suma el origen. Devuelve false si el radicado no es válido.
export function asegurarProceso(usuarioId: string, radicado: string, origen: OrigenProceso, confirmado = true): boolean {
  const info = parsear(radicado);
  if (!info) return false;
  const actual = db.prepare('SELECT origenes, confirmado FROM procesos WHERE usuario_id = ? AND radicado = ?').get(usuarioId, info.radicado) as any;
  if (!actual) {
    db.prepare(`INSERT INTO procesos (usuario_id, radicado, jurisdiccion, codigo_despacho, origenes, confirmado, actualizado)
      VALUES (?,?,?,?,?,?,?)`).run(usuarioId, info.radicado, jurisdiccion(info), info.codigoDespacho, JSON.stringify([origen]), confirmado ? 1 : 0, ahora());
  } else {
    const origenes = new Set<string>(JSON.parse(actual.origenes));
    origenes.add(origen);
    db.prepare('UPDATE procesos SET origenes = ?, confirmado = MAX(confirmado, ?) WHERE usuario_id = ? AND radicado = ?')
      .run(JSON.stringify([...origenes]), confirmado ? 1 : 0, usuarioId, info.radicado);
  }
  return true;
}

export function actualizarDatos(usuarioId: string, radicado: string, d: DatosProceso) {
  db.prepare(`UPDATE procesos SET
      despacho = COALESCE(?, despacho), codigo_despacho = COALESCE(?, codigo_despacho), clase = COALESCE(?, clase),
      reservado = COALESCE(?, reservado), ultima_actuacion = COALESCE(?, ultima_actuacion),
      url_fuente = COALESCE(?, url_fuente), url_expediente = COALESCE(?, url_expediente), actualizado = ?
    WHERE usuario_id = ? AND radicado = ?`).run(
    d.despacho ?? null, d.codigoDespacho ?? null, d.clase ?? null,
    d.reservado === undefined ? null : d.reservado ? 1 : 0, d.ultimaActuacion ?? null,
    d.urlFuente ?? null, d.urlExpediente ?? null, ahora(), usuarioId, radicado,
  );
}

export function procesosDe(usuarioId: string, soloConfirmados = true): Proceso[] {
  const filas = db.prepare(`SELECT * FROM procesos WHERE usuario_id = ? ${soloConfirmados ? 'AND confirmado = 1' : ''} ORDER BY radicado`).all(usuarioId);
  return filas.map(filaAProceso);
}

// Cada juzgado se consulta una sola vez (1 crédito); la respuesta queda guardada, aunque sea "no está".
export async function completarDespachos(usuarioId: string, procesos: Proceso[]) {
  if (config.modoDatos !== 'vivo') return;
  for (const p of procesos) {
    const codigo = p.codigoDespacho ?? p.radicado.slice(0, 12);
    const falta = db.prepare('SELECT 1 FROM procesos WHERE usuario_id = ? AND radicado = ? AND correo_despacho IS NULL').get(usuarioId, p.radicado);
    if (!falta) continue;
    const guardado = db.prepare('SELECT correo_despacho AS correo, ciudad FROM procesos WHERE codigo_despacho = ? AND correo_despacho IS NOT NULL LIMIT 1').get(codigo) as any;
    try {
      const d = guardado ?? await correoDelDespacho(codigo);
      db.prepare('UPDATE procesos SET correo_despacho = ?, ciudad = ? WHERE usuario_id = ? AND radicado = ?')
        .run(d?.correo ?? '', d?.ciudad ?? null, usuarioId, p.radicado);
    } catch { /* se intenta en la próxima corrida */ }
  }
}
