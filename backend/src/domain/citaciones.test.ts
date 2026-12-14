import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESQUEMA, contenido, fijaAudiencia, leerFecha, leerHora, recortar, validar, MAXIMO_CARACTERES } from './citaciones.js';
import { tapar, PARTE } from './privacidad.js';

// Textos de auto inventados: ni radicados, ni despachos, ni personas reales.
const AUTO = `JUZGADO NOVENO CIVIL DEL CIRCUITO
Auto interlocutorio. Fecha: tres (3) de diciembre de dos mil veintiséis (2026).
Vista la audiencia celebrada el 10 de noviembre de 2026, el despacho RESUELVE:
PRIMERO: FIJAR como fecha para la audiencia inicial el cinco (5) de marzo de dos mil veintisiete (2027) a las 9:00 a. m.
La diligencia se realizará de manera virtual por Microsoft Teams en el enlace https://teams.example.org/sala/abc123
SEGUNDO: Notifíquese por estado.`;
const HOY = '2026-12-14';
const FECHA_AUTO = '2026-12-03';

const cita = (x: Record<string, unknown> = {}) => ({
  tipo: 'inicial', fecha: '2027-03-05', hora: '09:00', texto_fecha: 'cinco (5) de marzo de dos mil veintisiete (2027)',
  texto_hora: '9:00 a. m.', modalidad: 'virtual', enlace: 'https://teams.example.org/sala/abc123', ...x,
});

test('el detector reconoce los autos que fijan, aplazan o reprograman audiencia, sin importar tildes', () => {
  for (const t of ['Auto fija fecha audiencia y/o diligencia', 'AUTO QUE SEÑALA FECHA PARA AUDIENCIA', 'Auto que senala fecha',
    'Auto reprograma audiencia', 'Auto aplaza diligencia de remate', 'Auto fija fecha de audiencia inicial',
    'Auto convoca a audiencia', 'Auto que fija nueva fecha', 'Auto ordena continuación de audiencia']) {
    assert.ok(fijaAudiencia(t), t);
  }
  for (const t of ['Fijacion Estado', 'Fijación de estados', 'Auto admite demanda', 'Auto inadmite', 'Sentencia', 'Al despacho', 'Citación para notificación personal', null]) {
    assert.ok(!fijaAudiencia(t), String(t));
  }
});

test('el esquema es estricto: additionalProperties false y todo requerido', () => {
  const item = (ESQUEMA.properties.citaciones as any).items;
  assert.equal(ESQUEMA.additionalProperties, false);
  assert.equal(item.additionalProperties, false);
  assert.deepEqual([...item.required].sort(), Object.keys(item.properties).sort());
});

test('lee fechas en números y en letras', () => {
  assert.equal(leerFecha('5 de marzo de 2027'), '2027-03-05');
  assert.equal(leerFecha('cinco (5) de marzo de dos mil veintisiete'), '2027-03-05');
  assert.equal(leerFecha('cinco de marzo de dos mil veintisiete'), '2027-03-05');
  assert.equal(leerFecha('el día treinta y uno (31) de marzo del año dos mil veintisiete (2027)'), '2027-03-31');
  assert.equal(leerFecha('primero (1º) de febrero de 2027'), '2027-02-01');
  assert.equal(leerFecha('Veintidós (22) de Abril de 2027'), '2027-04-22');
  assert.equal(leerFecha('05/03/2027'), '2027-03-05');
  assert.equal(leerFecha('05-03-27'), '2027-03-05');
  // Lo que no se puede leer sin adivinar
  assert.equal(leerFecha('cinco (6) de marzo de 2027'), null);
  assert.equal(leerFecha('5 de marzo'), null);
  assert.equal(leerFecha('31 de febrero de 2027'), null);
  assert.equal(leerFecha('próximo mes'), null);
});

test('lee horas en formato de 12 y 24 horas', () => {
  assert.equal(leerHora('9:00 a. m.'), '09:00');
  assert.equal(leerHora('9: 00 A.M'), '09:00');
  assert.equal(leerHora('2:30 p.m.'), '14:30');
  assert.equal(leerHora('14:00'), '14:00');
  assert.equal(leerHora('las 3 p. m.'), '15:00');
  assert.equal(leerHora('12:00 a. m.'), '00:00');
  assert.equal(leerHora('en la mañana'), null);
});

test('validar acepta la citación que está escrita en el auto y la reinterpreta igual', () => {
  const r = validar({ citaciones: [cita()] }, AUTO, FECHA_AUTO, HOY);
  assert.deepEqual(r, [{ tipo: 'inicial', fecha: '2027-03-05', hora: '09:00', modalidad: 'virtual', enlace: 'https://teams.example.org/sala/abc123' }]);
});

test('validar descarta la fecha que no aparece en el auto o que no dice lo mismo', () => {
  assert.deepEqual(validar({ citaciones: [cita({ texto_fecha: '6 de marzo de 2027', fecha: '2027-03-06' })] }, AUTO, FECHA_AUTO, HOY), []);
  // El fragmento sí está, pero el modelo dice otra fecha
  assert.deepEqual(validar({ citaciones: [cita({ fecha: '2027-03-06' })] }, AUTO, FECHA_AUTO, HOY), []);
});

test('validar descarta las fechas pasadas y las anteriores al auto', () => {
  const pasada = cita({ fecha: '2026-11-10', texto_fecha: '10 de noviembre de 2026' });
  assert.deepEqual(validar({ citaciones: [pasada] }, AUTO, FECHA_AUTO, HOY), []);
  // Si hoy ya es después de la audiencia, tampoco
  assert.deepEqual(validar({ citaciones: [cita()] }, AUTO, FECHA_AUTO, '2027-03-06'), []);
});

test('validar quita la hora o el enlace que no están escritos, y descarta tipos fuera de la lista', () => {
  const [c] = validar({ citaciones: [cita({ hora: '10:00', texto_hora: '10:00 a. m.', enlace: 'https://otra.example.org/x' })] }, AUTO, FECHA_AUTO, HOY);
  assert.equal(c.hora, null);
  assert.equal(c.enlace, null);
  assert.deepEqual(validar({ citaciones: [cita({ tipo: 'audiencia de Pedro' })] }, AUTO, FECHA_AUTO, HOY), []);
  assert.deepEqual(validar({ citaciones: [cita({ modalidad: 'telefonica' })] }, AUTO, FECHA_AUTO, HOY), []);
  assert.deepEqual(validar(null, AUTO, FECHA_AUTO, HOY), []);
  assert.deepEqual(validar({ citaciones: 'nada' }, AUTO, FECHA_AUTO, HOY), []);
});

test('validar no repite la misma citación', () => {
  assert.equal(validar({ citaciones: [cita(), cita()] }, AUTO, FECHA_AUTO, HOY).length, 1);
});

test('con el nombre tapado, la fecha se sigue validando y el nombre no viaja al modelo', () => {
  const auto = `${AUTO}\nComparece el señor Ernesto Valderrama Quintero, identificado con C.C. 79.123.456.`;
  const tapado = tapar(auto, ['Ernesto Valderrama Quintero']);
  assert.ok(!/Valderrama|Ernesto|79\.123/.test(tapado), tapado);
  assert.ok(tapado.includes(PARTE));
  const pedido = contenido(tapado, FECHA_AUTO);
  assert.ok(!/Valderrama/.test(pedido));
  assert.equal(validar({ citaciones: [cita()] }, tapado, FECHA_AUTO, HOY).length, 1);
});

test('el recorte conserva el final (la parte resolutiva)', () => {
  const largo = 'x'.repeat(MAXIMO_CARACTERES * 2) + 'RESUELVE: FIJAR';
  const r = recortar(largo);
  assert.equal(r.length, MAXIMO_CARACTERES);
  assert.ok(r.endsWith('RESUELVE: FIJAR'));
});
