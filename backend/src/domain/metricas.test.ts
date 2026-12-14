// Pruebas del cálculo de "Fuentes y despachos". Correr con: npx tsx --test src/domain/metricas.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasDeVentana, diasHastaEstado, esDecision, esFijacionEstado, MAX_DIAS_PAR, mediana, type ActuacionPar } from './metricas.js';

const act = (titulo: string, fecha: string, inicioTermino: string | null = null, radicado = 'A', fuente = 'cpnu'): ActuacionPar =>
  ({ radicado, fuente, titulo, fecha, inicioTermino });

test('mediana: impar, par, vacía y sin ordenar', () => {
  assert.equal(mediana([3, 1, 2]), 2);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([7]), 7);
  assert.equal(mediana([]), null);
  assert.equal(mediana([10, 0, 0, 0, 100]), 0); // un caso atascado no desfigura la cifra
  const v = [5, 1, 3];
  mediana(v);
  assert.deepEqual(v, [5, 1, 3]); // no altera la lista recibida
});

test('clasificación: decisiones y fijaciones sin depender de tildes ni mayúsculas', () => {
  assert.ok(esDecision('Auto inadmite demanda'));
  assert.ok(esDecision('AUTO QUE REQUIERE'));
  assert.ok(esDecision('Sentencia tutela primera Instancia'));
  assert.ok(!esDecision('Agreguese a autos'));
  assert.ok(!esDecision('Al despacho'));
  assert.ok(esFijacionEstado('Fijacion estado'));
  assert.ok(esFijacionEstado('Fijación de Estados'));
  assert.ok(esFijacionEstado('PUBLICACIÓN ESTADO'));
  assert.ok(!esFijacionEstado('Estado del despacho sin número de proceso: revíselo'));
  assert.ok(!esFijacionEstado('Recepción memorial'));
});

test('par decisión-estado: usa el "inicia término" de la fijación (formato CPNU)', () => {
  const pares = diasHastaEstado([
    act('Auto inadmite demanda', '2025-08-05'),
    act('Fijacion estado', '2025-08-05', '2025-08-06'),
    act('Recepción memorial', '2025-08-22'),
    act('Auto admite demanda', '2025-10-07'),
    act('Fijacion estado', '2025-10-07', '2025-10-08'),
  ]);
  assert.deepEqual(pares.map((p) => p.dias), [1, 1]);
});

test('sin término registrado se usa la fecha de la fijación; varias decisiones comparten estado', () => {
  const pares = diasHastaEstado([
    act('Auto decreta medida cautelar', '2026-03-02'),
    act('Auto libra mandamiento ejecutivo', '2026-03-03'),
    act('Fijación estado', '2026-03-06'),
  ]);
  assert.deepEqual(pares.map((p) => p.dias).sort(), [3, 4]);
});

test('sin fijación posterior, en otra fuente, de otro proceso o muy lejana: no hay par', () => {
  assert.deepEqual(diasHastaEstado([act('Fijacion estado', '2026-01-01', '2026-01-02'), act('Auto de trámite', '2026-01-05')]), []);
  assert.deepEqual(diasHastaEstado([act('Auto de trámite', '2026-01-05'), act('Fijacion estado', '2026-01-06', null, 'A', 'samai')]), []);
  assert.deepEqual(diasHastaEstado([act('Auto de trámite', '2026-01-05'), act('Fijacion estado', '2026-01-06', null, 'B')]), []);
  assert.deepEqual(diasHastaEstado([act('Auto de trámite', '2026-01-01'), act('Fijacion estado', '2026-03-01')]), []);
  assert.equal(diasHastaEstado([act('Auto de trámite', '2026-01-01'), act('Fijacion estado', `2026-01-${String(1 + MAX_DIAS_PAR).padStart(2, '0')}`)]).length, 1);
});

test('ventana de días: termina hoy y cruza el cambio de mes', () => {
  assert.deepEqual(diasDeVentana('2026-12-02', 3), ['2026-11-30', '2026-12-01', '2026-12-02']);
  assert.equal(diasDeVentana('2026-12-14', 14)[0], '2026-12-01');
});
