// Enlaces de expediente registrados a mano y lectura de un correo pegado. Base temporal, nunca data/app.db.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'litigo-accesos-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
process.env.DEMO_JURADO = '0';
process.env.MODO_DATOS = 'fixtures';

const { db } = await import('../db/index.js');
const { hoyBogota, sumarDias } = await import('../domain/fechas.js');
const { procesosB } = await import('../servicios/bandeja.js');
const Fastify = (await import('fastify')).default;
const { rutasAccesos } = await import('./accesos.js');

const HOY = hoyBogota();
const RAD = '11001310300420260012300';
const RAD_OTRO = '05001310300120250004500';
const CLAVE = 'Xy7#pQ93';

const ahora = new Date().toISOString();
for (const [id, correo] of [['u1', 'abogada.uno@ejemplo.co'], ['u2', 'abogado.dos@ejemplo.co']]) {
  db.prepare("INSERT INTO usuarios (id, correo, sirna_estado, creado) VALUES (?,?,'no_verificado',?)").run(id, correo, ahora);
  db.prepare('INSERT INTO sesiones (token, usuario_id, creado) VALUES (?,?,?)').run(`sesion-${id}`, id, ahora);
}
db.prepare(`INSERT INTO procesos (usuario_id, radicado, jurisdiccion, despacho, origenes, confirmado) VALUES (?,?,?,?,?,1)`)
  .run('u1', RAD, 'ordinaria', 'Juzgado 004 Civil del Circuito de Bogotá', '["manual"]');
// Un acceso que llegó por el buzón: no se puede quitar a mano.
db.prepare(`INSERT INTO accesos (id, usuario_id, radicado, sistema, enviado, vence, enlace, asociacion, id_mensaje) VALUES (?,?,?,?,?,?,?,?,?)`)
  .run('del-buzon', 'u1', RAD, 'sgde', sumarDias(HOY, -20), sumarDias(HOY, -5), 'https://sgde.ramajudicial.gov.co/viejo', 'confirmada', 'msg-1@cendoj');

const app = Fastify();
await app.register(rutasAccesos);
const como = (u: string) => ({ authorization: `Bearer sesion-${u}` });
after(async () => { await app.close(); rmSync(carpeta, { recursive: true, force: true }); });

const correoDespacho = `De: Juzgado 04 Civil Circuito - Bogotá <j04cctobta@cendoj.ramajudicial.gov.co>
Enviado: ${HOY.split('-').reverse().join('/')} 9:12
Para: abogada.uno@ejemplo.co
Asunto: Comparte expediente 11001-31-03-004-2026-00123-00

Buen día. Se comparte el expediente digital del proceso de la referencia:
https://etbcsj-my.sharepoint.com/:f:/g/personal/j04cctobta/EXPEDIENTE123?e=abc
Clave temporal: ${CLAVE}
El acceso estará disponible hasta ${sumarDias(HOY, 10)}.
Manual de usuario: https://www.ramajudicial.gov.co/manuales/sgde.pdf`;

test('leer un correo pegado: llena el formulario, oculta la clave y no guarda el texto', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/accesos/leer', headers: como('u1'), payload: { texto: correoDespacho } });
  assert.equal(r.statusCode, 200, r.body);
  const l = r.json();
  assert.deepEqual(l.radicados, [RAD]);
  assert.equal(l.enlace, 'https://etbcsj-my.sharepoint.com/:f:/g/personal/j04cctobta/EXPEDIENTE123?e=abc');
  assert.equal(l.vence, sumarDias(HOY, 10));
  assert.equal(l.recibido, HOY);
  assert.deepEqual(l.remitente, { correo: 'j04cctobta@cendoj.ramajudicial.gov.co', oficial: true });
  assert.equal(l.claveRecibida, true);
  assert.deepEqual(l.avisos, []);
  assert.ok(!r.body.includes(CLAVE), 'la clave no vuelve');
  const bitacora = JSON.stringify(db.prepare('SELECT * FROM bitacora').all());
  assert.ok(!bitacora.includes(CLAVE) && !bitacora.includes('Buen día'), 'el texto no se registra');
});

test('leer un correo pegado de un dominio que no es de la Rama: avisa', async () => {
  const falso = correoDespacho.replace('j04cctobta@cendoj.ramajudicial.gov.co', 'notificaciones@rama-judicial.co');
  const l = (await app.inject({ method: 'POST', url: '/api/accesos/leer', headers: como('u1'), payload: { texto: falso } })).json();
  assert.equal(l.remitente.oficial, false);
  assert.match(l.avisos.join(' '), /rama-judicial\.co, que no es un dominio oficial/);
  const sinDatos = (await app.inject({ method: 'POST', url: '/api/accesos/leer', headers: como('u1'), payload: { texto: 'hola' } })).json();
  assert.equal(sinDatos.enlace, null);
  assert.equal(sinDatos.avisos.length, 3); // sin remitente, sin enlace, sin radicado
  assert.equal((await app.inject({ method: 'POST', url: '/api/accesos/leer', headers: como('u1'), payload: { texto: '' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'POST', url: '/api/accesos/leer', payload: { texto: 'x' } })).statusCode, 401);
});

test('registrar un enlace: valida, guarda solo metadatos y cumple la solicitud de acceso pendiente', async () => {
  const enviar = (u: string, payload: object) => app.inject({ method: 'POST', url: '/api/accesos', headers: como(u), payload });
  const enlace = 'https://etbcsj-my.sharepoint.com/:f:/g/personal/j04cctobta/EXPEDIENTE123?e=abc';

  assert.equal((await enviar('u1', { radicado: RAD, enlace: 'http://inseguro.co/x' })).statusCode, 400);
  assert.equal((await enviar('u1', { radicado: '123', enlace })).statusCode, 400);
  assert.equal((await enviar('u1', { radicado: RAD_OTRO, enlace })).statusCode, 404); // no está en sus procesos
  assert.equal((await enviar('u2', { radicado: RAD, enlace })).statusCode, 404); // es de otra cuenta
  assert.equal((await enviar('u1', { radicado: RAD, enlace, recibido: sumarDias(HOY, 1) })).statusCode, 400);
  assert.equal((await enviar('u1', { radicado: RAD, enlace, recibido: HOY, vence: sumarDias(HOY, -1) })).statusCode, 400);

  // El abogado ya había pedido un acceso nuevo hoy, un minuto antes.
  db.prepare('UPDATE procesos SET acceso_pedido = ? WHERE usuario_id = ? AND radicado = ?').run(new Date(Date.now() - 60_000).toISOString(), 'u1', RAD);
  assert.ok(procesosB('u1')[0].solicitudAcceso);

  let r = await enviar('u1', { radicado: RAD, enlace, vence: sumarDias(HOY, 10) });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().nuevo, true);
  const fila = db.prepare('SELECT * FROM accesos WHERE id = ?').get(r.json().id) as any;
  assert.equal(fila.sistema, 'onedrive');
  assert.equal(fila.codigo_despacho, RAD.slice(0, 12));
  assert.equal(fila.despacho, 'Juzgado 004 Civil del Circuito de Bogotá');
  assert.match(fila.id_mensaje, /^manual-/);

  const p = procesosB('u1')[0];
  assert.equal(p.acceso.estado, 'vigente');
  assert.equal(p.acceso.enlace, enlace);
  assert.equal(p.acceso.registradoPorUsted, true);
  assert.equal(p.solicitudAcceso, null, 'el enlace nuevo cumple la solicitud');

  // El mismo enlace otra vez: no se repite, solo cambia el vencimiento.
  r = await enviar('u1', { radicado: RAD, enlace, vence: sumarDias(HOY, 2) });
  assert.equal(r.json().nuevo, false);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM accesos WHERE usuario_id = 'u1' AND enlace = ?").get(enlace) as any).n, 1);
  assert.equal(procesosB('u1')[0].acceso.estado, 'por_vencer');
});

test('quitar: solo los enlaces registrados a mano y solo los propios', async () => {
  const quitar = (u: string, id: string) => app.inject({ method: 'DELETE', url: `/api/accesos/${id}`, headers: como(u) });
  assert.equal((await quitar('u1', 'del-buzon')).statusCode, 404);
  const manual = (db.prepare("SELECT id FROM accesos WHERE usuario_id = 'u1' AND id_mensaje LIKE 'manual-%'").get() as any).id;
  assert.equal((await quitar('u2', manual)).statusCode, 404);
  assert.equal((await quitar('u1', manual)).statusCode, 200);
  // Vuelve a verse el del buzón, que ya venció.
  assert.equal(procesosB('u1')[0].acceso.estado, 'vencido');
});
