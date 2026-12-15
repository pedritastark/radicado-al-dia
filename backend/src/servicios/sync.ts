import { config } from '../config.js';
import { db, nuevoId, ahora, registrar } from '../db/index.js';
import { hoyBogota } from '../domain/fechas.js';
import type { EstadoCobertura, Fuente, Proceso } from '../domain/tipos.js';
import type { ConectorNovedades } from '../connectors/tipos.js';
import { cromaCpnu } from '../connectors/croma/cpnu.js';
import { cromaSamai } from '../connectors/croma/samai.js';
import { samaiConAhorro } from '../connectors/samai-con-ahorro.js';
import { cpnuDirecto } from '../connectors/cpnu-directo.js';
import { publicacionesProcesales } from '../connectors/publicaciones.js';
import { leerMockCe } from '../connectors/mock-ce.js';
import { procesarBuzon, type ResumenCorreos } from '../correo/procesar.js';
import { asegurarProceso, completarDespachos, procesosDe } from './procesos.js';
import { enlazarDecisiones, guardarAudiencia, guardarEvento, guardarResultado } from './novedades.js';
import { enviarAvisosNuevos } from './avisos.js';
import { iaDisponible } from '../connectors/claude.js';
import { leerAutosPendientes } from './citaciones.js';

// Conectores activos. La CPNU se consulta por su API pública; en modo fixtures se leen los datos guardados, sin red.
// SAMAI va por Croma; con la CPNU directa, Croma se consulta solo cuando la CPNU muestra un cambio o no tiene el proceso.
function conectores(usuarioId: string): ConectorNovedades[] {
  const directa = config.modoDatos === 'vivo' && config.cpnuDirecta.activa;
  return [directa ? cpnuDirecto : cromaCpnu, directa && config.samai.ahorro ? samaiConAhorro(usuarioId) : cromaSamai, publicacionesProcesales];
}

function cobertura(usuarioId: string, radicado: string, fuente: Fuente, estado: EstadoCobertura, detalle: string | null = null) {
  db.prepare(`INSERT INTO cobertura (usuario_id, radicado, fuente, dia, estado, detalle, actualizado) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (usuario_id, radicado, fuente, dia) DO UPDATE SET
      estado = CASE WHEN cobertura.estado = 'ok' THEN 'ok' ELSE excluded.estado END,
      detalle = CASE WHEN cobertura.estado = 'ok' THEN cobertura.detalle ELSE excluded.detalle END,
      actualizado = excluded.actualizado`).run(usuarioId, radicado, fuente, hoyBogota(), estado, detalle, ahora());
}

export interface ResultadoCorrida {
  omitida?: string;
  correos?: ResumenCorreos;
  procesos: number;
  novedades: number;
  revisados?: number; // procesos en que respondieron todas sus fuentes
  fallos?: number;
  avisos: string[]; // lo que no se pudo leer y no corresponde a un proceso de la lista
  porFuente: Record<string, { ok: number; fallo: number; na: number; nuevas: number }>;
  segundos?: Record<string, number>; // cuánto tardó cada fuente, para ver cuál es el cuello de botella
}

// De los correos bloqueados solo se guarda cuántos fueron: pueden ser personales y no van a la base.
const paraGuardar = (r: ResultadoCorrida) => ({ ...r, correos: r.correos && { ...r.correos, bloqueados: r.correos.bloqueados.length } });

// Volver a entrar no repite la corrida: cada proceso consultado gasta créditos de Croma.
export function actualizadoHacePoco(usuarioId: string, minutos = 30): boolean {
  const desde = new Date(Date.now() - minutos * 60_000).toISOString();
  return Boolean(db.prepare("SELECT 1 FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND modo != 'agregar' AND fin > ?").get(usuarioId, desde));
}

// Corrida por detrás: la pantalla muestra lo guardado y consulta el avance en el tablero.
// Con un radicado revisa solo ese proceso (modo "agregar"): no cuenta como revisión del día.
// También acepta una lista (importar desde un archivo): una sola corrida para todos.
export function iniciarCorrida(usuarioId: string, modo: string, soloRadicado?: string | string[]) {
  ejecutarCorrida(usuarioId, modo, soloRadicado).then((r) => {
    // Si había otra corrida en curso, el proceso recién agregado espera su turno.
    if (r.omitida && soloRadicado) setTimeout(() => iniciarCorrida(usuarioId, modo, soloRadicado), 20_000).unref();
  }).catch((e) => console.error(`Corrida ${modo} falló:`, e));
}

export async function ejecutarCorrida(usuarioId: string, modo = 'completa', soloRadicado?: string | string[]): Promise<ResultadoCorrida> {
  // Candado: no dos corridas a la vez para el mismo usuario.
  const limite = new Date(Date.now() - config.programacion.candadoMinutos * 60_000).toISOString();
  const activa = db.prepare("SELECT id FROM corridas WHERE usuario_id = ? AND estado = 'corriendo' AND inicio > ?").get(usuarioId, limite);
  if (activa) return { omitida: 'ya hay una corrida en curso', procesos: 0, novedades: 0, avisos: [], porFuente: {} };

  const idCorrida = nuevoId();
  db.prepare('INSERT INTO corridas (id, usuario_id, modo, inicio, estado) VALUES (?,?,?,?,?)').run(idCorrida, usuarioId, modo, ahora(), 'corriendo');
  const usuario = db.prepare('SELECT correo, nombre FROM usuarios WHERE id = ?').get(usuarioId) as any;
  const res: ResultadoCorrida = { procesos: 0, novedades: 0, avisos: [], porFuente: {} };

  try {
    if (!soloRadicado) {
      // 1. Buzón: accesos, citaciones, acuses y notificaciones; también agrega radicados nuevos.
      // Si el buzón falla, las demás fuentes se revisan igual.
      try {
        res.correos = await procesarBuzon(usuarioId);
        const n = res.correos.ilegibles;
        if (n) res.avisos.push(`${n === 1 ? '1 correo no se pudo leer' : `${n} correos no se pudieron leer`}: puede faltar un expediente o una citación. Conviene revisar el buzón.`);
        if (res.correos.gmail?.aviso) res.avisos.push(res.correos.gmail.aviso); // Gmail conectado: falló o retiró el permiso
      } catch (e) {
        console.error('Buzón:', e);
        res.avisos.push('El buzón no se pudo leer: pueden faltar expedientes, citaciones y notificaciones. Conviene revisarlo directamente.');
      }

      // 2. API mock del Consejo de Estado: procesos, actuaciones, solicitudes y audiencias.
      const ce = await ingerirMockCe(usuarioId, usuario.correo);
      if (ce) for (const p of procesosDe(usuarioId).filter((p) => p.jurisdiccion === 'contencioso')) cobertura(usuarioId, p.radicado, 'mock_ce', ce);
      if (ce === 'fallo') res.avisos.push('La API del Consejo de Estado no respondió: pueden faltar procesos, solicitudes y audiencias.');
    }

    // 3. Novedades por conector, con fila de control por proceso.
    // Las fuentes son servidores distintos: CPNU y SAMAI se consultan al mismo tiempo. Publicaciones va después
    // de la CPNU porque usa lo que ella confirma (despacho y reserva). Cada portal sigue recibiendo una consulta a la vez.
    const solo = soloRadicado === undefined ? null : new Set([soloRadicado].flat());
    // Los procesos de ejemplo de la demo no existen en las fuentes: no se consultan ni cuentan en la revisión.
    const misProcesos = () => procesosDe(usuarioId).filter((p) => !p.origenes.includes('ejemplo') && (!solo || solo.has(p.radicado)));
    let procesos = misProcesos();
    res.procesos = procesos.length;
    res.segundos = {};
    const revisar = async (c: ConectorNovedades) => {
      const t0 = Date.now();
      const actuales = misProcesos(); // la CPNU puede haber actualizado el despacho o la reserva
      const est = (res.porFuente[c.fuente] = { ok: 0, fallo: 0, na: 0, nuevas: 0 });
      const aplicables = actuales.filter((p) => c.aplica(p));
      for (const p of actuales.filter((p) => !c.aplica(p))) cobertura(usuarioId, p.radicado, c.fuente, 'na');
      for (const p of aplicables) cobertura(usuarioId, p.radicado, c.fuente, 'pend');
      const resultados = await c.consultar(aplicables);
      for (const r of resultados) {
        if (r.estado === 'ok') {
          const n = guardarResultado(usuarioId, c.fuente, r, usuario.nombre);
          est.ok++; est.nuevas += n; res.novedades += n;
          cobertura(usuarioId, r.radicado, c.fuente, 'ok', r.detalle ?? (n ? `${n} novedades` : 'sin novedades'));
        } else if (r.estado === 'no_encontrado') {
          est.na++;
          const p = actuales.find((x) => x.radicado === r.radicado);
          const detalle = p?.jurisdiccion === 'laboral_siugj' ? 'No está en la CPNU: sus novedades llegan por los correos de notificación' : 'Esta fuente no tiene el radicado';
          cobertura(usuarioId, r.radicado, c.fuente, p?.jurisdiccion === 'laboral_siugj' ? 'falta' : 'na', detalle);
        } else {
          est.fallo++;
          cobertura(usuarioId, r.radicado, c.fuente, 'fallo', r.detalle.slice(0, 200));
        }
      }
      res.segundos![c.fuente] = Math.round((Date.now() - t0) / 1000);
      return resultados;
    };
    const [cpnu, samai, publicaciones] = conectores(usuarioId);
    // Cada decisión de la CPNU con el estado que la notificó y su providencia, con lo que ya trajeron las dos fuentes.
    const enlazar = async () => {
      const deCpnu = await revisar(cpnu);
      const dePublicaciones = await revisar(publicaciones);
      try { enlazarDecisiones(usuarioId, deCpnu, dePublicaciones); }
      catch (e) { console.error('Enlace de providencias:', e); } // no detiene la corrida: las novedades ya quedaron guardadas
    };
    await Promise.all([enlazar(), revisar(samai)]);
    procesos = misProcesos();
    // 4. SIUGJ queda fuera del alcance del reto: no se le asigna una fila de cobertura propia.
    // 5. Ciudad y correo de los juzgados nuevos, del directorio oficial.
    await completarDespachos(usuarioId, procesos);

    Object.assign(res, contarRevisados(usuarioId, procesos));
    db.prepare('UPDATE corridas SET fin = ?, estado = ?, resumen = ? WHERE id = ?').run(ahora(), 'terminada', JSON.stringify(paraGuardar(res)), idCorrida);
  } catch (e) {
    db.prepare('UPDATE corridas SET fin = ?, estado = ?, resumen = ? WHERE id = ?').run(ahora(), 'fallida', String(e), idCorrida);
    throw e;
  }
  registrar(usuarioId, 'corrida', { modo, procesos: res.procesos, novedades: res.novedades });
  // Lo urgente que apareció en esta corrida llega como aviso del navegador, aunque LitiGO esté cerrado.
  enviarAvisosNuevos(usuarioId).catch((e) => console.error('Avisos push:', e));
  // Autos que fijan audiencia: la IA los lee y propone la fecha; la abogada decide. Por detrás: no demora la corrida
  // y, si falla, no la rompe.
  if (iaDisponible()) leerAutosPendientes(usuarioId).catch((e) => console.error('Lectura de autos:', (e as Error).message));
  return res;
}

function contarRevisados(usuarioId: string, procesos: Proceso[]) {
  const mios = new Set(procesos.map((p) => p.radicado));
  const filas = (db.prepare('SELECT radicado, estado FROM cobertura WHERE usuario_id = ? AND dia = ?').all(usuarioId, hoyBogota()) as { radicado: string; estado: EstadoCobertura }[])
    .filter((f) => mios.has(f.radicado));
  const conFalla = new Set(filas.filter((f) => f.estado === 'fallo').map((f) => f.radicado));
  const conRespuesta = new Set(filas.filter((f) => f.estado === 'ok').map((f) => f.radicado));
  return { revisados: [...conRespuesta].filter((r) => !conFalla.has(r)).length, fallos: filas.filter((f) => f.estado === 'fallo').length };
}

// null = la API no está configurada. Todo o nada: con un dato mal formado no queda a medias.
async function ingerirMockCe(usuarioId: string, correo: string): Promise<'ok' | 'fallo' | null> {
  try {
    const datos = await leerMockCe(correo);
    if (!datos) return null;
    db.transaction(() => {
      for (const p of datos.procesos) asegurarProceso(usuarioId, p.radicado, 'mock_ce');
      for (const a of datos.actuaciones) {
        guardarEvento(usuarioId, { radicado: a.radicado, fuente: 'mock_ce', idExterno: a.id, tipo: a.tipo, fecha: a.fecha, urlFuente: a.url ?? null });
      }
      for (const a of datos.audiencias) {
        guardarAudiencia(usuarioId, { radicado: a.radicado, fechaHora: a.fechaHora, tipo: a.tipo ?? null, enlace: a.enlace ?? null, fuente: 'mock_ce', idExterno: a.id });
      }
      db.prepare("DELETE FROM solicitudes WHERE usuario_id = ? AND fuente = 'mock_ce'").run(usuarioId);
      const insSol = db.prepare(`INSERT INTO solicitudes (id, usuario_id, radicado, numero, etapa, fechas, fuente, actualizado) VALUES (?,?,?,?,?,?,?,?)`);
      for (const s of datos.solicitudes) insSol.run(nuevoId(), usuarioId, s.radicado, s.numero ?? s.id, s.etapa, JSON.stringify(s.fechas), 'mock_ce', ahora());
    })();
    return 'ok';
  } catch (e) {
    console.error('API del Consejo de Estado:', e);
    return 'fallo';
  }
}
