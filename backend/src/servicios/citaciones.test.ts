import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Base SQLite temporal (fuera de data/app.db) y sin clave de Anthropic: todo con el modelo simulado.
const carpeta = process.env.CARPETA_PRUEBAS ?? join(tmpdir(), 'litigo-citaciones');
mkdirSync(carpeta, { recursive: true });
const archivo = join(carpeta, `citaciones-${process.pid}.db`);
process.env.DB_PATH = archivo;
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = ''; // sin ninguna clave: ni la de .env

const { db, nuevoId, ahora } = await import('../db/index.js');
const { modeloSimulado } = await import('../connectors/claude.js');
const { asegurarProceso } = await import('./procesos.js');
const { leerAutosPendientes, propuestasDe, aceptarPropuesta, descartarPropuesta } = await import('./citaciones.js');
const Fastify = (await import('fastify')).default;
const { requiereSesion } = await import('../api/auth.js');
const { rutasPropuestas } = await import('../api/propuestas.js');

after(() => { db.close(); for (const s of ['', '-wal', '-shm']) rmSync(archivo + s, { force: true }); });

const HOY = '2026-12-14';
const RADICADO = '11001310300920240012300'; // inventado
const PROVIDENCIA = 'https://publicacionesprocesales.ramajudicial.gov.co/documents/1/2/auto.pdf/x';
// Texto de auto inventado; el nombre está para comprobar que no viaja al modelo
const AUTO = `Auto del 3 de diciembre de 2026. Comparece el señor Ernesto Valderrama.
RESUELVE: FIJAR la audiencia inicial para el cinco (5) de marzo de dos mil veintisiete (2027), a las 9:00 a. m., de manera presencial.`;

function usuario(correo: string) {
  const id = nuevoId();
  db.prepare('INSERT INTO usuarios (id, correo, creado) VALUES (?,?,?)').run(id, correo, ahora());
  asegurarProceso(id, RADICADO, 'manual');
  return id;
}

function evento(usuarioId: string, x: { titulo: string; fecha?: string; providencia?: string | null; url?: string | null; fuente?: string }) {
  const id = nuevoId();
  const enlace = x.providencia === null ? null : JSON.stringify({ providencia: { fecha: x.fecha ?? '2026-12-03', enlace: x.providencia ?? PROVIDENCIA, fuente: 'publicaciones' } });
  db.prepare(`INSERT INTO eventos (id, usuario_id, radicado, fuente, id_externo, categoria, titulo, fecha, url_fuente, enlace_notificacion, creado)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, usuarioId, RADICADO, x.fuente ?? 'cpnu', id, 'providencia', x.titulo, x.fecha ?? '2026-12-03', x.url ?? null, enlace, ahora());
  return id;
}

const respuestaModelo = {
  citaciones: [{
    tipo: 'inicial', fecha: '2027-03-05', hora: '09:00', texto_fecha: 'cinco (5) de marzo de dos mil veintisiete (2027)',
    texto_hora: '9:00 a. m.', modalidad: 'presencial', enlace: null,
  }],
};

test('lee el auto que fija audiencia, guarda la propuesta y no lo vuelve a leer', async () => {
  const u = usuario('a@ejemplo.co');
  const auto = evento(u, { titulo: 'Auto fija fecha audiencia y/o diligencia' });
  evento(u, { titulo: 'Auto admite demanda' }); // no fija audiencia: no se lee
  evento(u, { titulo: 'Auto que fija fecha de audiencia', providencia: null }); // sin providencia: no se lee
  const leidas: string[] = [];
  const leer = async (url: string) => { leidas.push(url); return AUTO.replace('Ernesto Valderrama', '[PARTE]'); };
  const modelo = modeloSimulado(respuestaModelo);

  const r = await leerAutosPendientes(u, modelo, { leer, hoy: HOY });
  assert.deepEqual(r, { leidos: 1, propuestas: 1, fallos: 0, pendientes: 0 });
  assert.deepEqual(leidas, [PROVIDENCIA]);
  assert.equal(modelo.pedidos.length, 1);
  assert.ok(!/Valderrama/.test(modelo.pedidos[0].contenido));

  const [p] = propuestasDe(u, HOY);
  assert.equal(p.procesoId, RADICADO);
  assert.equal(p.novedadId, auto);
  assert.equal(p.titulo, 'Audiencia inicial');
  assert.equal(p.fecha, '2027-03-05');
  assert.equal(p.hora, '09:00');
  assert.equal(p.modalidad, 'presencial');
  assert.equal(p.fuenteUrl, PROVIDENCIA);
  const lectura = db.prepare("SELECT resultado FROM lecturas_ia WHERE usuario_id = ? AND origen = 'auto' AND origen_id = ?").get(u, auto) as any;
  assert.equal(lectura.resultado, 'ok');

  // Segunda corrida: nada que leer
  const r2 = await leerAutosPendientes(u, modelo, { leer, hoy: HOY });
  assert.equal(r2.leidos, 0);
  assert.equal(modelo.pedidos.length, 1);
  assert.equal(leidas.length, 1);
  // Del auto no se guardó texto: solo metadatos
  const guardado = JSON.stringify(db.prepare('SELECT * FROM propuestas_audiencia').all()) + JSON.stringify(db.prepare('SELECT * FROM bitacora').all());
  assert.ok(!/RESUELVE|Valderrama|PARTE/.test(guardado));
});

test('aceptar crea la audiencia en la agenda; descartar la saca de la lista', () => {
  const u = (db.prepare("SELECT id FROM usuarios WHERE correo = 'a@ejemplo.co'").get() as any).id;
  const [p] = propuestasDe(u, HOY);
  const otro = usuario('b@ejemplo.co');
  assert.equal(aceptarPropuesta(otro, p.id, null, HOY).ok, false); // no es suya
  const r = aceptarPropuesta(u, p.id, null, HOY);
  assert.ok(r.ok);
  const a = db.prepare("SELECT * FROM audiencias WHERE usuario_id = ? AND id_externo = ?").get(u, `propuesta-${p.id}`) as any;
  assert.equal(a.fecha_hora, '2027-03-05T09:00:00-05:00');
  assert.equal(a.tipo, 'Audiencia inicial');
  assert.equal(a.lugar, 'Presencial');
  assert.equal(a.fuente, 'manual');
  assert.equal(propuestasDe(u, HOY).length, 0);
  assert.deepEqual(aceptarPropuesta(u, p.id, null, HOY), { ok: false, codigo: 409, error: 'Ya está en la agenda' });
  assert.equal(descartarPropuesta(u, p.id).ok, false);
});

test('una lectura que falla se marca y se sigue con las demás; sin hora, aceptar la pide', async () => {
  const u = usuario('c@ejemplo.co');
  const malo = evento(u, { titulo: 'Auto reprograma audiencia', fecha: '2026-12-01', providencia: 'https://consultaprocesos.ramajudicial.gov.co:448/api/v2/Descarga/Documento/1' });
  const bueno = evento(u, { titulo: 'Auto fija fecha audiencia', fecha: '2026-12-03' });
  const leer = async (url: string) => { if (url.includes('consultaprocesos')) throw new Error('HTTP 503'); return AUTO; };
  const sinHora = { citaciones: [{ ...respuestaModelo.citaciones[0], hora: null, texto_hora: null }] };
  const r = await leerAutosPendientes(u, modeloSimulado(sinHora), { leer, hoy: HOY });
  assert.equal(r.fallos, 1);
  assert.equal(r.leidos, 1);
  const res = (id: string) => (db.prepare("SELECT resultado FROM lecturas_ia WHERE usuario_id = ? AND origen_id = ?").get(u, id) as any).resultado;
  assert.equal(res(malo), 'fallo');
  assert.equal(res(bueno), 'ok');
  const [p] = propuestasDe(u, HOY);
  assert.equal(p.hora, null);
  assert.equal(aceptarPropuesta(u, p.id, null, HOY).ok, false);
  assert.ok(aceptarPropuesta(u, p.id, '14:30', HOY).ok);
  assert.equal((db.prepare("SELECT fecha_hora FROM audiencias WHERE id_externo = ?").get(`propuesta-${p.id}`) as any).fecha_hora, '2027-03-05T14:30:00-05:00');
});

test('lo que el modelo inventa no se guarda, y los procesos con reserva no pasan por la IA', async () => {
  const u = usuario('d@ejemplo.co');
  evento(u, { titulo: 'Auto fija fecha audiencia', fecha: '2026-12-04' });
  const inventada = { citaciones: [{ ...respuestaModelo.citaciones[0], fecha: '2027-04-09', texto_fecha: '9 de abril de 2027' }] };
  const r = await leerAutosPendientes(u, modeloSimulado(inventada), { leer: async () => AUTO, hoy: HOY });
  assert.deepEqual([r.leidos, r.propuestas], [1, 0]);
  assert.equal(propuestasDe(u, HOY).length, 0);

  const v = usuario('e@ejemplo.co');
  db.prepare('UPDATE procesos SET reservado = 1 WHERE usuario_id = ?').run(v);
  evento(v, { titulo: 'Auto fija fecha audiencia' });
  const modelo = modeloSimulado(respuestaModelo);
  const r2 = await leerAutosPendientes(v, modelo, { leer: async () => AUTO, hoy: HOY });
  assert.equal(r2.leidos, 0);
  assert.equal(modelo.pedidos.length, 0);
});

test('con el modelo real y sin clave no se intenta nada', async () => {
  const u = usuario('f@ejemplo.co');
  evento(u, { titulo: 'Auto fija fecha audiencia' });
  let leidas = 0;
  const r = await leerAutosPendientes(u, undefined, { leer: async () => { leidas++; return AUTO; }, hoy: HOY });
  assert.equal(r.leidos, 0);
  assert.equal(leidas, 0);
});

test('la API lista, acepta y descarta solo las propuestas del usuario con sesión', async () => {
  const u = usuario('g@ejemplo.co');
  evento(u, { titulo: 'Auto señala fecha para audiencia', fecha: '2026-12-05' });
  await leerAutosPendientes(u, modeloSimulado(respuestaModelo), { leer: async () => AUTO, hoy: HOY });
  const sesion = (usuarioId: string) => { const t = nuevoId(); db.prepare('INSERT INTO sesiones (token, usuario_id, creado) VALUES (?,?,?)').run(t, usuarioId, ahora()); return t; };
  const app = Fastify();
  await app.register(async (priv) => { priv.addHook('preHandler', requiereSesion); rutasPropuestas(priv); });
  const pedir = (token: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, ...(payload && { payload }) });

  assert.equal((await app.inject({ method: 'GET', url: '/api/propuestas' })).statusCode, 401);
  const lista = (await pedir(sesion(u), 'GET', '/api/propuestas')).json();
  assert.match(lista.aviso, /Leído con IA/);
  assert.equal(lista.propuestas.length, 1);
  const id = lista.propuestas[0].id;
  const ajeno = sesion(usuario('h@ejemplo.co'));
  assert.equal((await pedir(ajeno, 'POST', `/api/propuestas/${id}/descartar`)).statusCode, 404);
  assert.equal((await pedir(ajeno, 'GET', '/api/propuestas')).json().propuestas.length, 0);
  assert.equal((await pedir(sesion(u), 'POST', `/api/propuestas/${id}/descartar`)).statusCode, 200);
  assert.equal((await pedir(sesion(u), 'GET', '/api/propuestas')).json().propuestas.length, 0);
  assert.equal((await pedir(sesion(u), 'POST', `/api/propuestas/${id}/aceptar`)).statusCode, 409);
  await app.close();
});
