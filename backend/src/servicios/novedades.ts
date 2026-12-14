import { db, nuevoId, ahora } from '../db/index.js';
import { categorizar, esDestacada, notificadoA } from '../domain/clasificar.js';
import { derivarMemoriales } from '../domain/memoriales.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import type { CategoriaEvento, Fuente } from '../domain/tipos.js';
import type { Actuacion, ResultadoConsulta } from '../connectors/tipos.js';
import { actualizarDatos } from './procesos.js';

interface NuevoEvento {
  radicado: string;
  fuente: Fuente;
  idExterno: string;
  tipo: string;
  fecha: string;
  urlFuente: string | null;
  forzarCategoria?: CategoriaEvento;
  notificadoAUsted?: boolean;
  terminoRegistrado?: Actuacion['terminoRegistrado'];
  visto?: boolean;
  tieneDocumentos?: boolean;
  documentos?: string[];
  consecutivo?: number | null;
  instancia?: string | null;
}

// Inserta si no existe (la unicidad es usuario + fuente + id externo). Devuelve true si es nuevo.
export function guardarEvento(usuarioId: string, e: NuevoEvento): boolean {
  const categoria = e.forzarCategoria ?? categorizar(e.tipo);
  const r = db.prepare(`INSERT OR IGNORE INTO eventos (id, usuario_id, radicado, fuente, id_externo, categoria, titulo,
      fecha, url_fuente, destacado, notificado_a_usted, termino_registrado, visto, tiene_documentos, documentos, consecutivo, instancia, creado)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    nuevoId(), usuarioId, e.radicado, e.fuente, e.idExterno, categoria, e.tipo,
    e.fecha, e.urlFuente, esDestacada(categoria) ? 1 : 0, e.notificadoAUsted ? 1 : 0,
    e.terminoRegistrado ? JSON.stringify(e.terminoRegistrado) : null, e.visto ? 1 : 0,
    e.tieneDocumentos ? 1 : 0, e.documentos?.length ? JSON.stringify(e.documentos) : null,
    e.consecutivo ?? null, e.instancia ?? null, ahora(),
  );
  // El consecutivo llegó después: se completa en lo ya guardado, sin contarlo como novedad.
  if (r.changes === 0 && e.consecutivo != null) {
    db.prepare(`UPDATE eventos SET consecutivo = ?, instancia = ? WHERE usuario_id = ? AND fuente = ? AND id_externo = ? AND consecutivo IS NULL`)
      .run(e.consecutivo, e.instancia ?? null, usuarioId, e.fuente, e.idExterno);
  }
  return r.changes > 0;
}

// Si la misma citación vuelve con otra hora o enlace, se actualiza.
export function guardarAudiencia(usuarioId: string, a: { radicado: string; fechaHora: string; tipo: string | null; enlace: string | null; fuente: Fuente; idExterno: string }) {
  db.prepare(`INSERT INTO audiencias (id, usuario_id, radicado, fecha_hora, tipo, enlace, fuente, id_externo) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT (usuario_id, fuente, id_externo) DO UPDATE SET fecha_hora = excluded.fecha_hora, tipo = excluded.tipo, enlace = excluded.enlace`)
    .run(nuevoId(), usuarioId, a.radicado, a.fechaHora, a.tipo, a.enlace, a.fuente, a.idExterno);
}

// Guarda el resultado de un conector y devuelve cuántas novedades nuevas hubo.
// Primera vez que se ve un proceso: el historial viejo entra como "visto"; solo lo de los últimos 7 días queda como novedad.
export function guardarResultado(usuarioId: string, fuente: Fuente, res: ResultadoConsulta, nombreAbogado: string | null): number {
  if (res.estado !== 'ok') return 0;
  actualizarDatos(usuarioId, res.radicado, res.proceso);
  if (res.proceso.reservado) return 0; // con reserva no se muestra detalle

  const yaVisto = (db.prepare('SELECT COUNT(*) n FROM eventos WHERE usuario_id = ? AND radicado = ? AND fuente = ?')
    .get(usuarioId, res.radicado, fuente) as any).n > 0;
  const corte = sumarDias(hoyBogota(), -7);
  let nuevas = 0;
  for (const a of res.actuaciones) {
    const esNueva = guardarEvento(usuarioId, {
      radicado: res.radicado, fuente, idExterno: a.idExterno, tipo: a.tipo, fecha: a.fecha,
      tieneDocumentos: a.tieneDocumentos, documentos: a.documentos, consecutivo: a.consecutivo, instancia: a.instancia,
      urlFuente: a.urlFuente, terminoRegistrado: a.terminoRegistrado,
      notificadoAUsted: notificadoA(nombreAbogado, a.anotacion),
      visto: !yaVisto && a.fecha < corte,
    });
    if (esNueva) nuevas++;
  }
  if (fuente === 'samai') actualizarMemoriales(usuarioId, res.radicado, res.actuaciones);
  return nuevas;
}

// Reconstruye las etapas de memoriales de SAMAI en cada corrida.
function actualizarMemoriales(usuarioId: string, radicado: string, acts: Actuacion[]) {
  const derivados = derivarMemoriales(acts.map((a) => ({ idExterno: a.idExterno, fecha: a.fecha, tipo: a.tipo, anotacion: a.anotacion, orden: a.orden })));
  db.prepare("DELETE FROM solicitudes WHERE usuario_id = ? AND radicado = ? AND fuente = 'samai'").run(usuarioId, radicado);
  // id_origen: la actuación del memorial, para buscar por consecutivo las decisiones que vinieron después.
  const ins = db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, id_origen, actualizado) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const m of derivados) ins.run(nuevoId(), usuarioId, radicado, m.numero, m.etapa, JSON.stringify(m.fechas), 'samai', m.idOrigen, ahora());
}
