// Pruebas de las decisiones posteriores a cada memorial. Correr: npx tsx --test src/domain/memoriales.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decisionesDesdeFecha, decisionesPorMemorial, type ActuacionRegistrada } from './memoriales.js';

const act = (id: string, consecutivo: number | null, fecha: string, tipo: string, instancia = '00', enlace?: string): ActuacionRegistrada =>
  ({ id, instancia, consecutivo, fecha, tipo, enlace });
const nombres = (l: { nombre: string }[] | undefined) => l?.map((d) => d.nombre);

test('ordena por consecutivo: un memorial registrado tarde no se lleva decisiones anteriores en el registro', () => {
  const acts = [
    act('m1', 2, '2026-11-10', 'RECIBE MEMORIALES POR CORREO ELECTRONICO'),
    act('a1', 1, '2026-11-01', 'Auto que admite la demanda'),
    act('a2', 3, '2026-11-15', 'Auto que requiere'),
    // Presentado el 5 de noviembre, registrado después del auto del 15: su fecha es anterior, su consecutivo no.
    act('m2', 4, '2026-11-05', 'Memorial'),
    act('a3', 5, '2026-11-20', 'Auto que decide recurso', '00', 'https://consultaprocesos.ramajudicial.gov.co/doc/1'),
  ];
  const r = decisionesPorMemorial(acts);
  assert.deepEqual(nombres(r.get('m1')), ['Auto que requiere']);
  assert.deepEqual(r.get('m2'), [{ nombre: 'Auto que decide recurso', fecha: '2026-11-20', enlace: 'https://consultaprocesos.ramajudicial.gov.co/doc/1' }]);
  // El auto anterior a todo memorial no se le atribuye a nadie.
  assert.ok(![...r.values()].flat().some((d) => d.nombre === 'Auto que admite la demanda'));
});

test('cada instancia lleva su propio consecutivo', () => {
  const acts = [
    act('p-m', 10, '2026-10-01', 'RECIBE MEMORIALES ONLINE AL DESPACHO', '00'),
    act('p-a', 11, '2026-10-20', 'Sentencia', '00'),
    // Segunda instancia: consecutivos bajos y fechas intercaladas con la primera.
    act('s-a0', 1, '2026-10-05', 'Auto que admite recurso de apelación', '01'),
    act('s-m', 2, '2026-10-10', 'RECIBE MEMORIALES POR CORREO ELECTRONICO', '01'),
    act('s-a', 3, '2026-10-25', 'Auto que corre traslado para alegar', '01'),
    act('s-b', 4, '2026-11-02', 'Auto que fija fecha', '01'),
  ];
  const r = decisionesPorMemorial(acts);
  assert.deepEqual(nombres(r.get('p-m')), ['Sentencia']);
  // "corre traslado" lo clasifica clasificar.ts como estado/notificación, no como decisión.
  assert.deepEqual(nombres(r.get('s-m')), ['Auto que fija fecha']);
});

test('"memoriales al despacho" no corta la lista; máximo tres, las más cercanas; sin decisiones da lista vacía', () => {
  const acts = [
    act('m', 1, '2026-12-01', 'RECIBE MEMORIALES POR CORREO ELECTRONICO'),
    act('d', 2, '2026-12-02', 'MEMORIALES AL DESPACHO'),
    act('a1', 3, '2026-12-03', 'Auto que admite'),
    act('x', 4, '2026-12-03', 'A LA SECRETARIA'),
    act('a2', 5, '2026-12-04', 'Auto interlocutorio'),
    act('a3', 6, '2026-12-05', 'Auto de sustanciación'),
    act('a4', 7, '2026-12-06', 'Sentencia'),
    act('m2', 8, '2026-12-07', 'Memorial'),
  ];
  const r = decisionesPorMemorial(acts);
  assert.deepEqual(nombres(r.get('m')), ['Auto que admite', 'Auto interlocutorio', 'Auto de sustanciación']);
  assert.deepEqual(r.get('m2'), []);
  assert.equal(r.has('d'), false);
});

test('sin consecutivo en la instancia se usa la fecha (mejor orden disponible)', () => {
  const acts = [
    act('a2', null, '2026-12-09', 'Auto que admite'),
    act('m', null, '2026-12-02', 'Memorial'),
    act('a1', null, '2026-11-30', 'Auto que inadmite'),
  ];
  assert.deepEqual(nombres(decisionesPorMemorial(acts).get('m')), ['Auto que admite']);
});

test('memorial sin actuación de origen: por fecha de radicación, hasta el siguiente memorial y sin repetir fuentes', () => {
  const acts = [
    act('c1', 7, '2026-12-03', 'Auto que admite', 'cpnu|1'),
    act('k1', null, '2026-12-03', 'AUTO QUE  ADMITE', 'mock_ce|'), // la misma decisión desde otra fuente
    act('c0', 6, '2026-11-28', 'Auto que inadmite', 'cpnu|1'),
    act('c2', 8, '2026-12-12', 'Sentencia', 'cpnu|1'),
  ];
  assert.deepEqual(decisionesDesdeFecha('2026-12-02', '2026-12-10', acts), [{ nombre: 'Auto que admite', fecha: '2026-12-03' }]);
  assert.deepEqual(nombres(decisionesDesdeFecha('2026-12-02', null, acts)), ['Auto que admite', 'Sentencia']);
  assert.deepEqual(decisionesDesdeFecha('2026-12-13', null, acts), []);
});
