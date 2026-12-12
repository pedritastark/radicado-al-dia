import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { COLUMNAS_NUEVAS, ESQUEMA } from './esquema.js';

mkdirSync(dirname(config.dbPath), { recursive: true });

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(ESQUEMA);
for (const [tabla, columna, tipo] of COLUMNAS_NUEVAS) {
  const existe = (db.pragma(`table_info(${tabla})`) as { name: string }[]).some((c) => c.name === columna);
  if (!existe) db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${tipo}`);
}

export const nuevoId = () => randomUUID();
export const ahora = () => new Date().toISOString();

export function registrar(usuarioId: string | null, accion: string, detalle?: unknown) {
  db.prepare('INSERT INTO bitacora (usuario_id, accion, detalle, fecha) VALUES (?, ?, ?, ?)')
    .run(usuarioId, accion, detalle === undefined ? null : JSON.stringify(detalle), ahora());
}
