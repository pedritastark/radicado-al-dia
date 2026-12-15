import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirConCpnu, decidirSinCpnu } from './samai-ahorro.js';

const HOY = '2026-12-15';
const base = { hoy: HOY, ultimaConsulta: '2026-12-14', correoNuevo: false, diasMaximo: 7 };

test('sin CPNU: primera vez, correo nuevo o revisión de control obligan a consultar Croma', () => {
  assert.equal(decidirSinCpnu({ ...base, ultimaConsulta: null })?.consultar, true);
  assert.equal(decidirSinCpnu({ ...base, correoNuevo: true })?.consultar, true);
  assert.equal(decidirSinCpnu({ ...base, ultimaConsulta: '2026-12-08' })?.consultar, true); // 7 días
  assert.equal(decidirSinCpnu({ ...base, ultimaConsulta: '2026-12-09' }), null); // 6 días: depende de la CPNU
  assert.equal(decidirSinCpnu(base), null);
});

test('la CPNU sin cambios desde la última consulta ahorra la consulta', () => {
  const d = decidirConCpnu(base, { estado: 'ok', ultima: '2026-12-11', reservado: false });
  assert.equal(d.consultar, false);
  assert.match(d.motivo, /Sin cambios según la CPNU \(última actuación del 11\/12\/2026\)/);
});

test('una actuación del mismo día de la consulta o posterior obliga a consultar', () => {
  // El mismo día: pudo registrarse después de consultar.
  assert.equal(decidirConCpnu(base, { estado: 'ok', ultima: '2026-12-14', reservado: false }).consultar, true);
  assert.equal(decidirConCpnu(base, { estado: 'ok', ultima: HOY, reservado: false }).consultar, true);
  // Ya consultado hoy y la CPNU marca hoy: se vuelve a consultar en cada corrida del día.
  assert.equal(decidirConCpnu({ ...base, ultimaConsulta: HOY }, { estado: 'ok', ultima: HOY, reservado: false }).consultar, true);
});

test('si la CPNU no tiene el proceso o no responde, Croma se consulta una vez al día', () => {
  for (const senal of [{ estado: 'no_esta' as const }, { estado: 'fallo' as const }, { estado: 'ok' as const, ultima: null, reservado: false }]) {
    assert.equal(decidirConCpnu(base, senal).consultar, true);
    const hoy = decidirConCpnu({ ...base, ultimaConsulta: HOY }, senal);
    assert.equal(hoy.consultar, false);
    assert.equal(hoy.motivo, 'Ya se revisó hoy en SAMAI');
  }
});

test('con reserva según la CPNU no se paga la consulta: no se muestra detalle', () => {
  assert.equal(decidirConCpnu(base, { estado: 'ok', ultima: HOY, reservado: true }).consultar, false);
});
