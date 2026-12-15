import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { db } from '../db/index.js';
import { hoyBogota } from '../domain/fechas.js';
import { actualizadoHacePoco, iniciarCorrida } from './sync.js';

// Modo jurado (DEMO_JURADO=1). Cada juez entra con su propio correo y ve solo su cuenta,
// que nace con una copia de los procesos de la cuenta semilla (solo metadatos de procesos públicos y datos de prueba).
const { activo, semilla, maxProcesosNuevos, minutosEntreRevisiones } = config.jurado;
export const modoJurado = activo;

const idSemilla = () => (db.prepare('SELECT id FROM usuarios WHERE correo = ?').get(semilla) as { id: string } | undefined)?.id;

// Copia la cuenta semilla en una cuenta nueva y vacía. No hace nada fuera del modo jurado ni en la propia semilla.
export function sembrarCuenta(usuarioId: string) {
  const origen = idSemilla();
  if (!activo || !origen || origen === usuarioId) return;
  if (db.prepare('SELECT 1 FROM procesos WHERE usuario_id = ? LIMIT 1').get(usuarioId)) return;
  const copiar = (tabla: string, nuevoId: boolean) => {
    const cols = (db.prepare(`PRAGMA table_info(${tabla})`).all() as { name: string }[]).map((c) => c.name);
    const filas = db.prepare(`SELECT * FROM ${tabla} WHERE usuario_id = ?`).all(origen) as Record<string, unknown>[];
    const ins = db.prepare(`INSERT OR IGNORE INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
    for (const f of filas) ins.run(...cols.map((c) => (c === 'usuario_id' ? usuarioId : c === 'id' && nuevoId ? randomUUID() : f[c])));
  };
  db.transaction(() => {
    copiar('procesos', false);
    copiar('cobertura', false);
    // La semilla se grabó otro día: su última revisión se presenta como la de hoy, para que la vista Revisión
    // no diga "no se pudo revisar" en procesos de ejemplo que nadie puede revisar en vivo.
    const hoy = hoyBogota();
    db.prepare(`INSERT OR IGNORE INTO cobertura (usuario_id, radicado, fuente, dia, estado, detalle, actualizado)
      SELECT usuario_id, radicado, fuente, ?, estado, detalle, ? FROM cobertura
      WHERE usuario_id = ? AND dia = (SELECT MAX(dia) FROM cobertura WHERE usuario_id = ?) AND dia < ?`)
      .run(hoy, new Date().toISOString(), usuarioId, usuarioId, hoy);
    for (const t of ['eventos', 'accesos', 'solicitudes', 'audiencias', 'tareas', 'propuestas_audiencia']) copiar(t, true);
    // Lo que la IA ya leyó en la semilla: los correos con su borrador y las lecturas hechas (para no volver a pagarlas).
    // Se refieren al mensaje por su id (m-…), no a la fila, así que se copian tal cual.
    copiar('mensajes_correo', false);
    copiar('lecturas_ia', false);
    // La última revisión de la semilla, para que la pantalla de Revisión no quede vacía.
    const c = db.prepare("SELECT * FROM corridas WHERE usuario_id = ? AND estado = 'terminada' AND modo != 'agregar' ORDER BY inicio DESC LIMIT 1").get(origen) as any;
    if (c) {
      // A las 8:30 a. m. de hoy (13:30 UTC), o hace 5 minutos si aún no es esa hora.
      const fin = new Date(Math.min(Date.parse(`${hoy}T13:32:40.000Z`), Date.now() - 5 * 60_000));
      const inicio = new Date(fin.getTime() - 160_000);
      db.prepare('INSERT INTO corridas (id, usuario_id, modo, inicio, fin, estado, resumen) VALUES (?,?,?,?,?,?,?)')
        .run(randomUUID(), usuarioId, 'programada', inicio.toISOString(), fin.toISOString(), c.estado, c.resumen);
    }
  })();
}

// Tope de procesos agregados por cuenta (cada uno se consulta en vivo y puede costar créditos de Croma).
export function puedeAgregar(usuarioId: string): boolean {
  if (!activo) return true;
  const origen = idSemilla();
  const nuevos = (db.prepare('SELECT COUNT(*) AS n FROM procesos WHERE usuario_id = ? AND radicado NOT IN (SELECT radicado FROM procesos WHERE usuario_id = ?)')
    .get(usuarioId, origen ?? '') as { n: number }).n;
  return nuevos < maxProcesosNuevos;
}

// "Revisar ahora": como máximo una vez cada N minutos por cuenta.
export function puedeRevisar(usuarioId: string): boolean {
  if (!activo) return true;
  const desde = new Date(Date.now() - minutosEntreRevisiones * 60_000).toISOString();
  return !db.prepare("SELECT 1 FROM corridas WHERE usuario_id = ? AND modo = 'manual' AND inicio > ?").get(usuarioId, desde);
}

export const avisoTope = `En la demo puedes agregar hasta ${maxProcesosNuevos} procesos.`;
export const avisoEspera = `En la demo, "Revisar ahora" se puede usar una vez cada ${minutosEntreRevisiones} minutos.`;

// Lo que pasa justo después de cualquier ingreso (correo, Google o Microsoft): en modo jurado, la cuenta nueva
// nace con la copia de la semilla y no se revisa sola; fuera de él, se revisan las fuentes si hace rato no se hace.
export function alEntrar(usuarioId: string) {
  sembrarCuenta(usuarioId);
  if (!modoJurado && !actualizadoHacePoco(usuarioId)) iniciarCorrida(usuarioId, 'ingreso');
}
