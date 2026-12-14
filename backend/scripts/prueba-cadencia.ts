// Pruebas de la cadencia de recordatorios y de la deduplicación de avisos. No envía push reales: el envío se
// reemplaza por una función que solo cuenta. Usa una base temporal, nunca data/app.db.
// Correr: npx tsx --test scripts/prueba-cadencia.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { calendarioHitos, hitosDeHoy, textoHito } from '../src/domain/cadencia.js';

// Diciembre de 2026: lunes 14, viernes 18, sábado 19, domingo 20, lunes 21, martes 22, miércoles 23.
const dias = (tipo: Parameters<typeof calendarioHitos>[0], fecha: string) => calendarioHitos(tipo, fecha).map((h) => `${h.hito}@${h.dia}`);

test('audiencia un lunes: "faltan 3 días" cae en sábado → viernes, que ya es el día hábil anterior', () => {
  assert.deepEqual(dias('audiencia', '2026-12-21T09:00:00-05:00'), ['faltan7@2026-12-14', 'anterior@2026-12-18', 'hoy@2026-12-21']);
});

test('audiencia un miércoles: "faltan 3 días" cae en domingo → lunes; la audiencia no se recuerda ya pasada', () => {
  assert.deepEqual(dias('audiencia', '2026-12-23T14:30:00-05:00'), ['faltan7@2026-12-16', 'faltan3@2026-12-21', 'anterior@2026-12-22', 'hoy@2026-12-23']);
});

test('enlace que vence un sábado: sin aviso "hoy"; ya vencido se avisa el lunes', () => {
  assert.deepEqual(dias('enlace', '2026-12-19'), ['faltan7@2026-12-14', 'faltan3@2026-12-16', 'anterior@2026-12-18', 'vencido@2026-12-21']);
});

test('enlace que vence un domingo', () => {
  assert.deepEqual(dias('enlace', '2026-12-20'), ['faltan7@2026-12-14', 'faltan3@2026-12-17', 'anterior@2026-12-18', 'vencido@2026-12-21']);
});

test('tarea para un viernes: 3 días antes, el día hábil anterior, el mismo día y una vez vencida (el lunes)', () => {
  assert.deepEqual(dias('tarea', '2026-12-18'), ['faltan3@2026-12-15', 'anterior@2026-12-17', 'hoy@2026-12-18', 'vencido@2026-12-21']);
});

test('fecha con hora de la noche se lee en hora de Bogotá, no en UTC', () => {
  // 23:59 del viernes 18 en Bogotá = 04:59 del sábado 19 en UTC.
  assert.equal(hitosDeHoy('2026-12-18', [{ tipo: 'enlace', fecha: '2026-12-19T04:59:59Z' }])[0].hito, 'hoy');
});

test('hitos de hoy: viernes 18', () => {
  const r = hitosDeHoy('2026-12-18', [
    { tipo: 'audiencia', fecha: '2026-12-21T09:00:00-05:00' },
    { tipo: 'enlace', fecha: '2026-12-19' },
    { tipo: 'tarea', fecha: '2026-12-18' },
    { tipo: 'tarea', fecha: '2026-12-18', hecho: true },
    { tipo: 'audiencia', fecha: '2026-12-30T09:00:00-05:00' }, // sin hito hoy
  ]);
  assert.deepEqual(r.map((h) => [h.vencimiento.tipo, h.hito, h.texto]), [
    ['audiencia', 'anterior', 'Audiencia el lunes'],
    ['enlace', 'anterior', 'El enlace vence mañana'],
    ['tarea', 'hoy', 'Tarea para hoy'],
  ]);
});

test('sábado y domingo no avisan; lo del fin de semana sale el lunes', () => {
  const lista = [{ tipo: 'enlace' as const, fecha: '2026-12-19' }, { tipo: 'tarea' as const, fecha: '2026-12-18' }];
  assert.deepEqual(hitosDeHoy('2026-12-19', lista), []);
  assert.deepEqual(hitosDeHoy('2026-12-20', lista), []);
  assert.deepEqual(hitosDeHoy('2026-12-21', lista).map((h) => [h.hito, h.texto]), [['vencido', 'El enlace venció'], ['vencido', 'Tarea vencida']]);
  // Una sola vez: el martes ya no se recuerda.
  assert.deepEqual(hitosDeHoy('2026-12-22', lista), []);
});

test('textos', () => {
  assert.equal(textoHito('audiencia', '2026-12-14', '2026-12-21T09:00:00-05:00'), 'Audiencia en 7 días');
  assert.equal(textoHito('enlace', '2026-12-16', '2026-12-19'), 'El enlace vence en 3 días');
  assert.equal(textoHito('tarea', '2026-12-17', '2026-12-18'), 'Tarea para mañana');
  assert.equal(textoHito('audiencia', '2026-12-23', '2026-12-23T14:30:00-05:00'), 'Audiencia hoy');
});

test('deduplicación persistente: cada clave se avisa una sola vez; las decisiones van juntas', async () => {
  process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), 'litigo-prueba-')), 'prueba.db');
  const { avisarNuevos } = await import('../src/servicios/avisos.js');
  const enviados: string[] = [];
  const enviarCon = async (_u: string, c: { title: string }) => (enviados.push(c.title), 1);
  const avisos = [
    { clave: 'hito:p1:audiencia:a1:faltan3:2026-12-23', titulo: 'Audiencia en 3 días', cuerpo: '', prioridad: 2 },
    { clave: 'hito:p1:enlace:2026-12-19:vencido:2026-12-19', titulo: 'El enlace venció', cuerpo: '', prioridad: 1 },
    { clave: 'dec:n1', titulo: 'Decisión nueva: Auto', cuerpo: '', prioridad: 3, grupo: 'decisiones' as const },
    { clave: 'dec:n2', titulo: 'Decisión nueva: Auto', cuerpo: '', prioridad: 3, grupo: 'decisiones' as const },
  ];
  assert.equal(await avisarNuevos('u1', avisos, { enviarCon }), 3);
  assert.deepEqual(enviados, ['El enlace venció', 'Audiencia en 3 días', '2 decisiones nuevas en tus procesos']);
  // La corrida de las 10:45 no repite nada.
  assert.equal(await avisarNuevos('u1', avisos, { enviarCon }), 0);
  // Otro hito del mismo proceso sí es nuevo; otro usuario tiene su propia cuenta.
  const otro = { clave: 'hito:p1:audiencia:a1:anterior:2026-12-23', titulo: 'Audiencia mañana', cuerpo: '', prioridad: 1 };
  assert.equal(await avisarNuevos('u1', [...avisos, otro], { enviarCon }), 1);
  assert.equal(await avisarNuevos('u2', [otro], { marcarSolo: true, enviarCon }), 0);
  assert.equal(await avisarNuevos('u2', [otro], { enviarCon }), 0);
  assert.equal(enviados.length, 4);
});
