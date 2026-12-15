import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Base temporal y sin clave de Anthropic: nada de red. Se fija antes de importar la base.
const carpeta = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'asistente-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = ''; // sin ninguna clave: ni la de .env

const { db, ahora } = await import('../db/index.js');
const { modeloSimulado, IaNoDisponible, MENSAJE_IA_NO_DISPONIBLE } = await import('../connectors/claude.js');
const { preguntar, ErrorAsistente } = await import('./asistente.js');
const { hoyBogota } = await import('../domain/fechas.js');

after(() => { db.close(); rmSync(carpeta, { recursive: true, force: true }); });

const RAD = '11001310300120240012300';
const RES = '11001311000220240000100'; // familia: reservado
const AJENO = '05001310300320230045600';
const EV = 'aaaaaaaa-0000-4000-8000-000000000001';

const usuario = (id: string) => db.prepare('INSERT INTO usuarios (id, correo, creado) VALUES (?,?,?)').run(id, `${id}@ejemplo.co`, ahora());
const proceso = (u: string, radicado: string, despacho: string, reservado = 0) =>
  db.prepare(`INSERT INTO procesos (usuario_id, radicado, jurisdiccion, despacho, reservado, origenes, actualizado) VALUES (?,?,?,?,?,?,?)`)
    .run(u, radicado, 'ordinaria', despacho, reservado, '["manual"]', ahora());

usuario('u1'); usuario('u2');
proceso('u1', RAD, 'Juzgado 001 Civil del Circuito de Bogotá');
proceso('u1', RES, 'Juzgado 002 de Familia de Bogotá');
proceso('u2', AJENO, 'Juzgado 003 Civil del Circuito de Medellín');
db.prepare(`INSERT INTO eventos (id, usuario_id, radicado, fuente, id_externo, categoria, titulo, fecha, url_fuente, creado) VALUES (?,?,?,?,?,?,?,?,?,?)`)
  .run(EV, 'u1', RAD, 'cpnu', 'x1', 'providencia', 'Auto admite demanda', '2026-12-01', 'https://consultaprocesos.ramajudicial.gov.co/x', ahora());
db.prepare(`INSERT INTO cobertura (usuario_id, radicado, fuente, dia, estado, actualizado) VALUES (?,?,?,?,?,?)`).run('u1', RAD, 'cpnu', hoyBogota(), 'ok', ahora());

const respuesta = {
  parrafos: [
    { texto: 'El 1 de diciembre el despacho registró Auto admite demanda.', citas: [EV] },
    { texto: 'Sin cita.', citas: [] },
  ],
  fueraDeAlcance: false, sinDatos: false,
};

test('responde con citas completas, descarta lo que no cita y no guarda la pregunta', async () => {
  const modelo = modeloSimulado(respuesta);
  const pregunta = '¿Qué pasó con el auto que pidió Pedro Pérez Gómez?';
  const r = await preguntar('u1', RAD, pregunta, [{ pregunta: 'antes', respuesta: 'algo' }], modelo);
  assert.equal(r.parrafos.length, 1);
  assert.equal(r.descartados, 1);
  assert.deepEqual(r.parrafos[0].citas, [{ id: EV, tipo: 'Auto admite demanda', fecha: '2026-12-01', enlace: 'https://consultaprocesos.ramajudicial.gov.co/x' }]);
  assert.match(r.aviso, /No es consejo jurídico/);

  const p = modelo.pedidos[0];
  assert.equal(p.esfuerzo, 'medium');
  assert.ok(!/pedro|p[eé]rez/i.test(p.contenido), 'la pregunta llega al modelo sin nombres');
  assert.ok(p.contenido.includes('"CPNU": "revisada"'));
  assert.ok(p.contenido.includes('<conversacion_anterior>'));

  const bitacora = db.prepare("SELECT detalle FROM bitacora WHERE accion = 'asistente'").all() as { detalle: string }[];
  assert.equal(bitacora.length, 1);
  assert.ok(!/pedro|auto|qu[eé] pas/i.test(bitacora[0].detalle), bitacora[0].detalle);
  assert.deepEqual(JSON.parse(bitacora[0].detalle), { radicado: RAD, turnos: 1, parrafos: 1, descartados: 1, fueraDeAlcance: false, sinDatos: false });
});

test('historial de más de 6 turnos se recorta', async () => {
  const modelo = modeloSimulado(respuesta);
  const historial = Array.from({ length: 10 }, (_, i) => ({ pregunta: `p${i}`, respuesta: `r${i}` }));
  await preguntar('u1', RAD, 'Hola', historial, modelo);
  assert.ok(!modelo.pedidos[0].contenido.includes('Pregunta: p3\n') && modelo.pedidos[0].contenido.includes('Pregunta: p4\n'));
});

test('proceso reservado: 403 y no llama al modelo', async () => {
  const modelo = modeloSimulado(respuesta);
  await assert.rejects(preguntar('u1', RES, '¿Qué pasó?', [], modelo), (e: any) =>
    e instanceof ErrorAsistente && e.codigo === 403 && e.message === 'Proceso con reserva: el asistente no lo consulta');
  assert.equal(modelo.pedidos.length, 0);
});

test('proceso de otro usuario o inexistente: 404', async () => {
  const modelo = modeloSimulado(respuesta);
  await assert.rejects(preguntar('u1', AJENO, '¿Qué pasó?', [], modelo), (e: any) => e.codigo === 404);
  await assert.rejects(preguntar('u1', '123', '¿Qué pasó?', [], modelo), (e: any) => e.codigo === 404);
  assert.equal(modelo.pedidos.length, 0);
});

test('pregunta vacía o larga: 400', async () => {
  const modelo = modeloSimulado(respuesta);
  await assert.rejects(preguntar('u1', RAD, '   ', [], modelo), (e: any) => e.codigo === 400);
  await assert.rejects(preguntar('u1', RAD, 'x'.repeat(501), [], modelo), (e: any) => e.codigo === 400);
  assert.equal(modelo.pedidos.length, 0);
});

test('modelo no disponible: 503 con el mensaje común', async () => {
  const modelo = modeloSimulado(() => { throw new IaNoDisponible('Falta ANTHROPIC_API_KEY'); });
  await assert.rejects(preguntar('u1', RAD, '¿Qué pasó?', [], modelo), (e: any) => e.codigo === 503 && e.message === MENSAJE_IA_NO_DISPONIBLE);
});

test('la ruta exige sesión y responde 403/503 por HTTP', async () => {
  const { default: Fastify } = await import('fastify');
  const { rutas } = await import('../api/rutas.js');
  const app = Fastify();
  await app.register(rutas);
  db.prepare('INSERT INTO sesiones (token, usuario_id, creado) VALUES (?,?,?)').run('tok', 'u1', ahora());
  const url = (r: string) => `/api/procesos/${r}/preguntar`;
  const sin = await app.inject({ method: 'POST', url: url(RAD), payload: { pregunta: 'x' } });
  assert.equal(sin.statusCode, 401);
  const headers = { authorization: 'Bearer tok' };
  const res = await app.inject({ method: 'POST', url: url(RES), headers, payload: { pregunta: 'x' } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.json().error, 'Proceso con reserva: el asistente no lo consulta');
  // Sin ANTHROPIC_API_KEY el modelo real no está disponible: 503, sin red.
  const ia = await app.inject({ method: 'POST', url: url(RAD), headers, payload: { pregunta: '¿Qué pasó?' } });
  assert.equal(ia.statusCode, 503);
  assert.equal(ia.json().error, MENSAJE_IA_NO_DISPONIBLE);
  await app.close();
});
