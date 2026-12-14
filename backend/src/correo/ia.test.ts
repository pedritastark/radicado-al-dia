import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeloSimulado } from '../connectors/claude.js';
import { leerCorreoConIa, leerFecha, leerHora, textoParaModelo, validarLectura, validarPropuestas } from './ia.js';
import type { CorreoCrudo } from './leer.js';

const TEXTO = `Asunto: Comunicación proceso 11001310300420260012300

Se informa que se fija fecha para audiencia de conciliación el diecisiete (17) de diciembre de dos mil veintiséis (2026) a las 9:00 a. m.
La diligencia será virtual por https://call.lifesizecloud.com/123456.`;

const buena = { tipo: 'conciliacion', fecha: '2026-12-17', hora: '09:00', texto_fecha: 'diecisiete (17) de diciembre de dos mil veintiséis (2026)', texto_hora: '9:00 a. m.', modalidad: 'virtual', enlace: 'https://call.lifesizecloud.com/123456' };

test('leer fechas y horas como se escriben en los correos', () => {
  assert.equal(leerFecha('17/12/2026'), '2026-12-17');
  assert.equal(leerFecha('17-12-26'), '2026-12-17');
  assert.equal(leerFecha('2026-12-17'), '2026-12-17');
  assert.equal(leerFecha('el 17 de diciembre de 2026'), '2026-12-17');
  assert.equal(leerFecha('diecisiete (17) de diciembre de dos mil veintiséis (2026)'), '2026-12-17');
  assert.equal(leerFecha('31/02/2026'), null);
  assert.equal(leerFecha('próximo martes'), null);
  assert.equal(leerHora('9:00 a. m.'), '09:00');
  assert.equal(leerHora('2:30 p.m.'), '14:30');
  assert.equal(leerHora('12:00 a.m.'), '00:00');
  assert.equal(leerHora('14:00'), '14:00');
  assert.equal(leerHora('3 p. m.'), '15:00');
  assert.equal(leerHora('a las tres'), null);
});

test('una propuesta vale solo si la fecha y la hora están escritas en el correo y coinciden', () => {
  const [p, ...resto] = validarPropuestas([buena], TEXTO, ['https://call.lifesizecloud.com/123456'], '2026-12-12');
  assert.equal(resto.length, 0);
  assert.deepEqual(p, { tipo: 'conciliacion', fecha: '2026-12-17', hora: '09:00', fechaHora: '2026-12-17T09:00:00-05:00', modalidad: 'virtual', enlace: 'https://call.lifesizecloud.com/123456' });
});

test('se descarta lo que el modelo inventa o lee mal', () => {
  const casos = [
    { ...buena, texto_fecha: '20 de diciembre de 2026', fecha: '2026-12-20' }, // no está en el correo
    { ...buena, fecha: '2026-12-18' }, // el fragmento dice otra fecha
    { ...buena, tipo: 'audiencia_rara' }, // fuera de la lista cerrada
    { ...buena, modalidad: 'telepatica' },
    { ...buena, fecha: '17/12/2026' }, // formato que no es AAAA-MM-DD
  ];
  for (const c of casos) assert.deepEqual(validarPropuestas([c], TEXTO, [], '2026-12-12'), [], JSON.stringify(c));
  // Ya pasó: el correo es posterior a la fecha
  assert.deepEqual(validarPropuestas([buena], TEXTO, [], '2026-12-18'), []);
});

test('hora o enlace que no se comprueban quedan vacíos, sin perder la fecha', () => {
  const [sinHora] = validarPropuestas([{ ...buena, hora: '10:00' }], TEXTO, [], '2026-12-12');
  assert.equal(sinHora.hora, null);
  assert.equal(sinHora.fechaHora, '2026-12-17');
  const [sinEnlace] = validarPropuestas([{ ...buena, enlace: 'https://falso.example/sala' }], TEXTO, [], '2026-12-12');
  assert.equal(sinEnlace.enlace, null);
  // Escrito en el correo, pero de un sitio que no es de audiencias
  const otro = `${TEXTO}\nhttps://bit.ly/abc`;
  assert.equal(validarPropuestas([{ ...buena, enlace: 'https://bit.ly/abc' }], otro, [], '2026-12-12')[0].enlace, null);
  // Repetida: una sola
  assert.equal(validarPropuestas([buena, buena], TEXTO, [], '2026-12-12').length, 1);
});

test('tipo y pideAlgo solo de las listas cerradas', () => {
  assert.deepEqual(validarLectura({ tipo: 'demanda_urgente', pideAlgo: 'sí', propuestas: 'x' }, TEXTO, [], '2026-12-12'), { tipo: 'otro', pideAlgo: false, propuestas: [] });
  assert.equal(validarLectura({ tipo: 'requerimiento', pideAlgo: true, propuestas: [] }, TEXTO, [], '2026-12-12').tipo, 'requerimiento');
  assert.equal(validarLectura(null, TEXTO, [], '2026-12-12').tipo, 'otro');
});

test('al modelo viaja el texto tapado, sin clave ni nombres, y con esfuerzo bajo', async () => {
  const c: CorreoCrudo = {
    idMensaje: 'g-2', remitente: 'despacho.prueba04@cendoj.ramajudicial.gov.co', destinatarios: ['abogada@ejemplo.co'],
    asunto: 'Comunicación proceso 11001310300420260012300', fecha: '2026-12-12T15:00:00.000Z',
    texto: 'El señor Pedro Pérez Gómez, C.C. 79.123.456, teléfono 3001234567. Clave temporal: Xy7#kL9q.\nSe fija fecha para audiencia de conciliación el 17/12/2026 a las 9:00 a. m.',
    enlaces: [],
  };
  const texto = textoParaModelo(c, ['Laura Martínez']);
  assert.doesNotMatch(texto, /Pedro|Pérez|79\.123|3001234567|Xy7#kL9q/);
  const modelo = modeloSimulado({ tipo: 'citacion_audiencia', pideAlgo: false, propuestas: [{ ...buena, texto_fecha: '17/12/2026', enlace: null, modalidad: 'sin_informar' }] });
  const l = await leerCorreoConIa(modelo, c, '2026-12-12');
  assert.equal(modelo.pedidos[0].esfuerzo, 'low');
  assert.doesNotMatch(modelo.pedidos[0].contenido, /Pedro|79\.123|Xy7#kL9q/);
  assert.equal(l.propuestas.length, 1);
  assert.equal(l.propuestas[0].fechaHora, '2026-12-17T09:00:00-05:00');
});
