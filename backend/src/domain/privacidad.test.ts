import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tapar, sinNombres, nombresDeSujetos, PARTE, DOCUMENTO, CONTACTO } from './privacidad.js';

test('tapa los nombres conocidos completos y por palabras, sin importar tildes', () => {
  const nombres = nombresDeSujetos('Demandante: José Pérez Gómez | Demandado: Banco Nacional S.A.');
  const t = tapar('Se corre traslado a JOSE PEREZ GOMEZ. El señor Pérez no asistió.', nombres);
  assert.ok(!/p[eé]rez/i.test(t), t);
  assert.ok(t.includes(PARTE));
  assert.ok(t.includes('Se corre traslado a'));
});

test('no tapa palabras genéricas de razones sociales ni despachos', () => {
  const t = tapar('El Banco Nacional y el Juzgado 004 Civil del Circuito de Bogotá', ['Banco Nacional S.A.']);
  assert.ok(t.includes('Juzgado 004 Civil del Circuito de Bogotá'), t);
});

test('tapa nombres tras un trato o un papel, aunque no estén en los sujetos', () => {
  assert.equal(tapar('comparece el señor Pedro Ramírez'), `comparece el señor ${PARTE}`);
  assert.ok(tapar('la demandante Ana María Torres presentó').includes(PARTE));
  assert.equal(tapar('señor Juez Civil'), 'señor Juez Civil');
  assert.equal(tapar('DEMANDANTE INFORMA CORREOS'), 'DEMANDANTE INFORMA CORREOS');
});

test('tapa cédulas, correos y teléfonos siempre', () => {
  const t = tapar('identificado con C.C. No. 79.123.456, correo ana@correo.co, celular 310 555 1234');
  assert.ok(t.includes(DOCUMENTO), t);
  assert.ok(t.includes(CONTACTO), t);
  assert.ok(!/79\.123|ana@|555/.test(t), t);
});

test('conserva fechas y horas del auto', () => {
  const t = tapar('FIJAR el 5 de marzo de 2027 a las 9:00 a. m. para la audiencia inicial');
  assert.equal(t, 'FIJAR el 5 de marzo de 2027 a las 9:00 a. m. para la audiencia inicial');
});

test('sinNombres tapa nombres sueltos en una pregunta pero deja despachos', () => {
  const t = sinNombres('¿Qué pasó con Carlos Andrés Mejía en el Juzgado Civil del Circuito?');
  assert.ok(!/Mej[ií]a/.test(t), t);
  assert.ok(t.includes('Juzgado Civil del Circuito'), t);
});
