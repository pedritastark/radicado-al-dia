// Resumen diario por correo con un transporte simulado de nodemailer (jsonTransport: no sale nada a la red) y una
// base temporal, nunca data/app.db. Ningún correo real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'litigo-correo-diario-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
process.env.SMTP_URL = 'smtp://127.0.0.1:9'; // nunca se usa: el transporte se reemplaza
process.env.CORREO_REMITENTE = 'LitiGO <resumen@litigo.invalid>';
process.env.OAUTH_URL_BASE = 'https://litigo.ejemplo.co';
process.env.DEMO_JURADO = '0';
process.env.MODO_DATOS = 'fixtures';
process.env.VAPID_PUBLIC_KEY = '';
process.env.VAPID_PRIVATE_KEY = '';

const { createTransport } = await import('nodemailer');
const { db } = await import('../db/index.js');
const { alHabil, habilAnterior } = await import('../domain/cadencia.js');
const { hoyBogota, sumarDias } = await import('../domain/fechas.js');
const svc = await import('./correo-diario.js');
const Fastify = (await import('fastify')).default;
const { rutasPreferencias } = await import('../api/preferencias.js');

const enviados: any[] = [];
const simulado = createTransport({ jsonTransport: true });
// Se guarda cada mensaje (ya serializado por nodemailer) para revisar destinatario y contenido.
const transporte = {
  sendMail: async (m: any) => {
    const info = await simulado.sendMail(m);
    enviados.push({ envelope: info.envelope, ...JSON.parse(String(info.message)) });
    return info;
  },
} as any;

const HOY = alHabil(hoyBogota());
const AYER_HABIL = habilAnterior(HOY);
const RAD = '11001310300420260012300';
const RAD_RES = '11001311000120260004500'; // juzgado de familia: reservado

function crearUsuario(id: string, correo: string, activo: boolean) {
  db.prepare("INSERT INTO usuarios (id, correo, nombre, sirna_estado, creado) VALUES (?,?,?,?,?)").run(id, correo, 'Abogada Prueba', 'no_verificado', new Date().toISOString());
  const proc = db.prepare(`INSERT INTO procesos (usuario_id, radicado, jurisdiccion, despacho, clase, reservado, origenes, confirmado)
    VALUES (?,?,?,?,?,?,?,1)`);
  proc.run(id, RAD, 'ordinaria', 'Juzgado 004 Civil del Circuito de Bogotá', 'Verbal', 0, '["manual"]');
  proc.run(id, RAD_RES, 'ordinaria', 'Juzgado 001 de Familia de Bogotá', 'Custodia', 0, '["manual"]');
  const ev = db.prepare(`INSERT INTO eventos (id, usuario_id, radicado, fuente, id_externo, categoria, titulo, fecha, url_fuente, creado)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  const ahora = new Date().toISOString();
  ev.run(`${id}-e1`, id, RAD, 'cpnu', `${id}-1`, 'providencia', 'Auto fija fecha audiencia', AYER_HABIL, 'https://consultaprocesos.ramajudicial.gov.co/fuente-1', ahora);
  ev.run(`${id}-e2`, id, RAD_RES, 'cpnu', `${id}-2`, 'providencia', 'Auto decreta pruebas', AYER_HABIL, 'https://consultaprocesos.ramajudicial.gov.co/reservado', ahora);
  // Vieja y detectada hace tiempo: cuenta como sin revisar, pero no se lista.
  ev.run(`${id}-e3`, id, RAD, 'cpnu', `${id}-3`, 'secretaria', 'Constancia secretarial', sumarDias(HOY, -40), null, '2020-01-01T00:00:00.000Z');
  const au = db.prepare('INSERT INTO audiencias (id, usuario_id, radicado, fecha_hora, tipo, enlace, fuente, id_externo) VALUES (?,?,?,?,?,?,?,?)');
  au.run(`${id}-a1`, id, RAD, `${sumarDias(HOY, 1)}T09:00:00-05:00`, 'Audiencia inicial', 'https://sala.virtual/abc', 'correo', `${id}-a1`);
  au.run(`${id}-a2`, id, RAD_RES, `${sumarDias(HOY, 2)}T10:00:00-05:00`, 'Audiencia de conciliación', null, 'correo', `${id}-a2`);
  db.prepare(`INSERT INTO tareas (id, usuario_id, radicado, titulo, nota, vence, estado, creada, actualizada) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(`${id}-t1`, id, RAD, 'Llamar a Pedro Ramírez', 'nota privada', sumarDias(HOY, 2), 'pendiente', ahora, ahora);
  db.prepare("INSERT INTO corridas (id, usuario_id, modo, inicio, fin, estado, resumen) VALUES (?,?,?,?,?,?,?)")
    .run(`${id}-c1`, id, 'programada', ahora, ahora, 'terminada', JSON.stringify({ avisos: [] }));
  const cob = db.prepare('INSERT INTO cobertura (usuario_id, radicado, fuente, dia, estado, detalle, actualizado) VALUES (?,?,?,?,?,?,?)');
  cob.run(id, RAD, 'cpnu', hoyBogota(), 'fallo', null, ahora);
  cob.run(id, RAD_RES, 'cpnu', hoyBogota(), 'ok', null, ahora);
  if (activo) svc.cambiarResumenDiario(id, true);
}

before(() => {
  svc.usarTransporte(transporte);
  crearUsuario('u1', 'abogada.uno@ejemplo.co', true);
  crearUsuario('u2', 'abogado.dos@ejemplo.co', false);
  crearUsuario('u3', 'correo-no-valido', true); // su envío falla: no debe detener a los demás
});
after(() => { svc.usarTransporte(null); db.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('un envío por usuario activo, solo a su propio correo; los errores de uno no detienen a los demás', async () => {
  const r = await svc.enviarResumenes(HOY, { esperaMaxMs: 0 });
  assert.equal(r.enviados, 1);
  assert.equal(r.fallidos, 1);
  assert.equal(enviados.length, 1);
  const m = enviados[0];
  assert.deepEqual(m.envelope.to, ['abogada.uno@ejemplo.co']);
  assert.equal(m.to.length, 1);
  assert.ok(!m.cc && !m.bcc);
  assert.equal(m.envelope.from, 'resumen@litigo.invalid');
  assert.match(m.subject, /^LitiGO · /);
  assert.match(m.list.unsubscribe, /^https:\/\/litigo\.ejemplo\.co\/api\/baja\/[a-f0-9]{48}$/);
  // El que falló queda sin marcar, para que un reintento lo envíe.
  const u3 = db.prepare("SELECT ultimo_resumen FROM preferencias WHERE usuario_id = 'u3'").get() as any;
  assert.equal(u3.ultimo_resumen, null);
  const u1 = db.prepare("SELECT ultimo_resumen FROM preferencias WHERE usuario_id = 'u1'").get() as any;
  assert.equal(u1.ultimo_resumen, HOY);
});

test('no repite el mismo día', async () => {
  const antes = enviados.length;
  const r = await svc.enviarResumenes(HOY, { esperaMaxMs: 0 });
  assert.equal(r.enviados, 0);
  assert.equal(enviados.length, antes);
});

test('contenido: metadatos, reserva sin detalle, sin nombres ni tareas escritas, estado de la revisión', () => {
  const m = enviados[0];
  for (const cuerpo of [m.text, m.html]) {
    assert.ok(cuerpo.includes('Auto fija fecha audiencia'));
    assert.ok(cuerpo.includes('110013103004-2026-00123-00'));
    assert.ok(cuerpo.includes('https://consultaprocesos.ramajudicial.gov.co/fuente-1'));
    assert.ok(cuerpo.includes('Proceso con reserva'));
    assert.ok(!cuerpo.includes('20260004500') && !/familia|conciliaci|decreta pruebas|\/reservado/i.test(cuerpo), 'reservado con detalle');
    assert.ok(!/Pedro|Ram[ií]rez|nota privada|Abogada Prueba/.test(cuerpo), 'nombres o texto de tareas');
    assert.ok(!cuerpo.includes('Constancia secretarial'), 'novedad vieja listada');
    assert.match(cuerpo, /no se revisó CPNU \(1 proceso\)/i);
    assert.ok(!/sin novedades|nada nuevo/i.test(cuerpo));
  }
  assert.ok(m.text.includes('Audiencia mañana'));
  assert.ok(m.text.includes('3 novedades sin revisar'));
});

test('la bitácora guarda conteos, no contenido', () => {
  const filas = db.prepare("SELECT accion, detalle FROM bitacora WHERE usuario_id IN ('u1','u3') AND accion LIKE 'resumen_correo%'").all() as any[];
  const envio = filas.find((f) => f.accion === 'resumen_correo');
  assert.ok(envio);
  assert.deepEqual(Object.keys(JSON.parse(envio.detalle)).sort(), ['audiencias', 'enlaces', 'novedades', 'reservados', 'tareas']);
  for (const f of filas) assert.ok(!/\d{23}|Auto|@|http/.test(f.detalle ?? ''), f.detalle);
  assert.ok(filas.some((f) => f.accion === 'resumen_correo_fallo'));
});

test('fin de semana no se envía', async () => {
  const sabado = (() => { let d = HOY; while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 6) d = sumarDias(d, 1); return d; })();
  const r = await svc.enviarResumenes(sabado, { esperaMaxMs: 0 });
  assert.equal(r.omitido, 'no es día hábil');
});

test('API: preferencias, prueba con límite y baja por token sin sesión', async () => {
  const app = Fastify();
  await app.register(rutasPreferencias);
  db.prepare('INSERT INTO sesiones (token, usuario_id, creado) VALUES (?,?,?)').run('sesion-u2', 'u2', new Date().toISOString());
  const auth = { authorization: 'Bearer sesion-u2' };

  assert.equal((await app.inject({ method: 'GET', url: '/api/preferencias' })).statusCode, 401);
  let r = await app.inject({ method: 'GET', url: '/api/preferencias', headers: auth });
  assert.deepEqual(r.json(), { resumenDiario: false, disponible: true });

  r = await app.inject({ method: 'PATCH', url: '/api/preferencias', headers: auth, payload: { resumenDiario: 'sí' } });
  assert.equal(r.statusCode, 400);
  r = await app.inject({ method: 'PATCH', url: '/api/preferencias', headers: auth, payload: { resumenDiario: true } });
  assert.deepEqual(r.json(), { resumenDiario: true, disponible: true });

  // Prueba: al propio correo, con [Prueba] en el asunto; la segunda en menos de 10 minutos se rechaza.
  const antes = enviados.length;
  r = await app.inject({ method: 'POST', url: '/api/preferencias/resumen/prueba', headers: auth });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(enviados.length, antes + 1);
  assert.deepEqual(enviados.at(-1).envelope.to, ['abogado.dos@ejemplo.co']);
  assert.match(enviados.at(-1).subject, /^\[Prueba\] LitiGO/);
  r = await app.inject({ method: 'POST', url: '/api/preferencias/resumen/prueba', headers: auth });
  assert.equal(r.statusCode, 429);
  assert.equal(enviados.length, antes + 1);
  // La prueba no cuenta como el resumen del día.
  assert.equal((db.prepare("SELECT ultimo_resumen FROM preferencias WHERE usuario_id = 'u2'").get() as any).ultimo_resumen, null);

  // Baja con el token del enlace, sin sesión.
  const { baja_token } = db.prepare("SELECT baja_token FROM preferencias WHERE usuario_id = 'u2'").get() as any;
  assert.match(baja_token, /^[a-f0-9]{48}$/);
  assert.notEqual(baja_token, (db.prepare("SELECT baja_token FROM preferencias WHERE usuario_id = 'u1'").get() as any).baja_token);
  r = await app.inject({ method: 'GET', url: `/api/baja/${baja_token}` });
  assert.equal(r.statusCode, 200);
  assert.match(r.headers['content-type'] as string, /text\/html/);
  assert.ok(r.body.includes('ya no recibirás el resumen diario'));
  r = await app.inject({ method: 'GET', url: '/api/preferencias', headers: auth });
  assert.equal(r.json().resumenDiario, false);
  r = await app.inject({ method: 'GET', url: '/api/baja/no-es-un-token' });
  assert.equal(r.statusCode, 404);
  await app.close();
});
