// Separa lo inventado de la demo de los procesos reales.
// La base de la demo mezclaba datos reales (CPNU, SAMAI, Publicaciones) con historias inventadas (correos de ejemplo,
// API simulada del Consejo de Estado y algunas actuaciones escritas a mano) sobre radicados que sí existen.
// Este script pasa cada historia inventada a un gemelo ficticio: mismo despacho, consecutivo 999xx (no existe),
// marcado "PROCESO DE EJEMPLO" y con origen 'ejemplo' (nunca se consulta en las fuentes). Lo real queda donde estaba.
//
// Uso (sobre una COPIA de la base):  DB_PATH=/tmp/demo.db npx tsx scripts/separar-ejemplos.ts [--fixtures] [--seco]
//   --seco      solo muestra el mapa radicado real → ficticio
//   --fixtures  reescribe también data/fixtures/correos/correos.json y data/fixtures/mock-ce/datos.json
import { readFileSync, writeFileSync } from 'node:fs';
import { db } from '../src/db/index.js';
import { config } from '../src/config.js';

const SEMILLA = config.jurado.semilla;
const seco = process.argv.includes('--seco');
const conFixtures = process.argv.includes('--fixtures');
const ETIQUETA = ' · PROCESO DE EJEMPLO';
// Tareas de la abogada que hablan de una historia inventada (las demás son notas propias y se quedan).
const TAREA_DE_HISTORIA = /acceso|audiencia|notificad|medida cautelar/i;

const u = db.prepare('SELECT id FROM usuarios WHERE correo = ?').get(SEMILLA) as { id: string } | undefined;
if (!u) throw new Error(`No está la cuenta semilla ${SEMILLA}`);

// Lo inventado: correos y API simulada, actuaciones escritas a mano (900000xxx) y la publicación sin PDF.
const INVENTADO = `(fuente IN ('correo','mock_ce') OR id_externo LIKE '9000%' OR (fuente = 'publicaciones' AND url_fuente LIKE '%/inicio'))`;
const reales = (db.prepare(`
  SELECT radicado FROM eventos WHERE usuario_id = ? AND ${INVENTADO}
  UNION SELECT radicado FROM accesos WHERE usuario_id = ?
  UNION SELECT radicado FROM audiencias WHERE usuario_id = ? AND fuente IN ('correo','mock_ce')
  UNION SELECT radicado FROM solicitudes WHERE usuario_id = ? AND fuente IN ('correo','mock_ce')
  ORDER BY radicado`).all(u.id, u.id, u.id, u.id) as { radicado: string }[])
  .map((f) => f.radicado)
  .filter((r) => (db.prepare("SELECT origenes FROM procesos WHERE usuario_id = ? AND radicado = ?").get(u.id, r) as { origenes: string } | undefined)?.origenes.includes('ejemplo') === false);

// 23 dígitos: despacho (12) + año (4) + consecutivo (5) + instancia (2). Se cambia solo el consecutivo.
const mapa = new Map(reales.map((r, i) => [r, `${r.slice(0, 16)}999${String(i + 1).padStart(2, '0')}${r.slice(21)}`]));
for (const [r, f] of mapa) console.log(`${r} → ${f}`);
if (seco) process.exit(0);

const guion = (r: string) => `${r.slice(0, 5)}-${r.slice(5, 7)}-${r.slice(7, 9)}-${r.slice(9, 12)}-${r.slice(12, 16)}-${r.slice(16, 21)}-${r.slice(21)}`;
const corto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}-${r.slice(21)}`; // como lo escribe SAMAI en el asunto

db.transaction(() => {
  for (const [r, f] of mapa) {
    const p = db.prepare('SELECT * FROM procesos WHERE usuario_id = ? AND radicado = ?').get(u.id, r) as Record<string, any>;
    const cols = Object.keys(p);
    const gemelo: Record<string, unknown> = {
      ...p, radicado: f, despacho: `${p.despacho ?? 'Despacho'}${ETIQUETA}`, origenes: JSON.stringify(['ejemplo']),
      ultima_actuacion: null, url_fuente: null, url_expediente: null,
    };
    db.prepare(`INSERT INTO procesos (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => gemelo[c]));
    // La estrella y el "ya pedí el acceso" son parte de la historia: pasan al gemelo.
    const origenes = (JSON.parse(p.origenes) as string[]).filter((o) => o !== 'correo' && o !== 'mock_ce');
    db.prepare('UPDATE procesos SET origenes = ?, destacado = 0, acceso_pedido = NULL WHERE usuario_id = ? AND radicado = ?')
      .run(JSON.stringify(origenes.length ? origenes : ['manual']), u.id, r);

    const cambiar = (tabla: string, donde: string, columnasTexto: string[]) => {
      const set = ['radicado = ?', ...columnasTexto.map((c) => `${c} = replace(${c}, ?, ?)`)].join(', ');
      db.prepare(`UPDATE ${tabla} SET ${set} WHERE usuario_id = ? AND radicado = ? AND ${donde}`)
        .run(f, ...columnasTexto.flatMap(() => [r, f]), u.id, r);
    };
    cambiar('eventos', INVENTADO, ['id_externo', 'url_fuente']);
    cambiar('accesos', '1', ['enlace']);
    cambiar('audiencias', "fuente IN ('correo','mock_ce')", ['id_externo']);
    cambiar('solicitudes', "fuente IN ('correo','mock_ce')", ['id_origen']);
    for (const t of db.prepare('SELECT id, titulo FROM tareas WHERE usuario_id = ? AND radicado = ?').all(u.id, r) as { id: string; titulo: string }[]) {
      if (TAREA_DE_HISTORIA.test(t.titulo)) db.prepare('UPDATE tareas SET radicado = ? WHERE id = ?').run(f, t.id);
    }
  }
})();

// Que la base sea una plantilla limpia: sin sesiones ni bitácora.
db.exec('DELETE FROM sesiones; DELETE FROM bitacora;');
console.log(`Procesos de ejemplo: ${mapa.size}. Procesos reales sin nada inventado.`);

if (conFixtures) {
  for (const archivo of ['data/fixtures/correos/correos.json', 'data/fixtures/mock-ce/datos.json']) {
    let texto = readFileSync(archivo, 'utf8');
    for (const [r, f] of mapa) texto = texto.replaceAll(r, f).replaceAll(guion(r), guion(f)).replaceAll(corto(r), corto(f));
    writeFileSync(archivo, texto);
    console.log(`Reescrito ${archivo}`);
  }
}
