// Pruebas del clasificador de actuaciones y de "en qué va cada proceso". Puras: sin base de datos ni red.
// Uso: npx tsx --test scripts/prueba-hitos.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriaActuacion, categorizar } from '../src/domain/clasificar.js';
import { hitosProceso } from '../src/domain/hitos.js';

const HOY = '2026-12-14';

test('categoriaActuacion no depende de tildes, mayúsculas ni espacios repetidos', () => {
  const casos: [string, ReturnType<typeof categoriaActuacion>][] = [
    ['Fijacion Estado', 'fijacion_estado'],
    ['  FIJACIÓN    ESTADO ', 'fijacion_estado'],
    ['fijación de estados', 'fijacion_estado'],
    ['POR ESTADO', 'fijacion_estado'],
    ['Auto Inadmite  Auto No Avoca', 'decision'],
    ['AUTO   QUE  ADMITE RECURSO DE APELACIÓN', 'decision'],
    ['Sentencia', 'decision'],
    ['Fallo de tutela', 'decision'],
    ['Auto agrega memorial', 'decision'],
    ['Autorización de retiro', 'otra'],
    ['Al Despacho', 'al_despacho'],
    ['Memorial   al   DESPACHO', 'al_despacho'],
    ['MEMORIALES AL DESPACHO', 'al_despacho'],
    ['AL DESPACHO POR REPARTO', 'al_despacho'],
    ['Recepción memorial', 'memorial'],
    ['RECIBE MEMORIALES POR CORREO ELECTRONICO', 'memorial'],
    ['A la Secretaría', 'otra'],
    [' Radicación de Proceso', 'otra'],
    ['', 'otra'],
  ];
  for (const [nombre, esperada] of casos) assert.equal(categoriaActuacion(nombre), esperada, nombre);
});

test('categorizar (la de memoriales, bandeja y avisos) no cambia', () => {
  assert.equal(categorizar('MEMORIALES AL DESPACHO'), 'memorial');
  assert.equal(categorizar('Fijacion estado'), 'estado_notificacion');
  assert.equal(categorizar('Auto admite demanda'), 'providencia');
  assert.equal(categorizar('Al despacho'), 'secretaria');
});

test('tildes y espacios raros: reconoce la decisión y el al despacho', () => {
  const h = hitosProceso([
    { nombre: '  AUTO   QUE  ADMITE  la demanda ', fecha: '2026-11-02', enlace: 'https://ejemplo.gov.co/doc/1' },
    { nombre: 'FIJACIÓN   DE  ESTADOS', fecha: '2026-11-03' },
    { nombre: 'memorial  AL  despacho', fecha: '2026-12-04' },
  ], HOY);
  assert.deepEqual(h, {
    ultimaDecision: { nombre: '  AUTO   QUE  ADMITE  la demanda ', fecha: '2026-11-02', enlace: 'https://ejemplo.gov.co/doc/1' },
    alDespacho: { desde: '2026-12-04', dias: 10 },
  });
});

test('una decisión posterior en la misma instancia cierra el al despacho', () => {
  const h = hitosProceso([
    { nombre: 'Al despacho', fecha: '2026-10-05', instancia: '00' },
    { nombre: 'Auto decide', fecha: '2026-10-20', instancia: '00' },
  ], HOY);
  assert.equal(h.alDespacho, undefined);
  assert.equal(h.ultimaDecision?.nombre, 'Auto decide');
});

test('al despacho con decisión posterior en OTRA instancia: sigue al despacho', () => {
  const h = hitosProceso([
    { nombre: 'Auto requiere', fecha: '2026-09-01', instancia: '01' },
    { nombre: 'Al despacho memorial', fecha: '2026-10-05', instancia: '01' },
    { nombre: 'Sentencia', fecha: '2026-11-20', instancia: '00' },
  ], HOY);
  assert.deepEqual(h.alDespacho, { desde: '2026-10-05', dias: 70 });
  assert.equal(h.ultimaDecision?.nombre, 'Sentencia'); // la última decisión es de cualquier instancia
});

test('una decisión sin instancia conocida cierra el al despacho de cualquier instancia', () => {
  const h = hitosProceso([
    { nombre: 'Al despacho', fecha: '2026-10-05', instancia: '01' },
    { nombre: 'Auto fija fecha audiencia', fecha: '2026-10-06' },
  ], HOY);
  assert.equal(h.alDespacho, undefined);
});

test('cuenta desde el último al despacho abierto; el mismo día decide el orden si lo hay', () => {
  const h = hitosProceso([
    { nombre: 'Al despacho', fecha: '2026-11-01' },
    { nombre: 'Memorial al despacho', fecha: '2026-12-01', orden: 1 },
    { nombre: 'Auto', fecha: '2026-12-01', orden: 2 },
    { nombre: 'Al despacho', fecha: '2026-12-01', orden: 3 },
  ], HOY);
  assert.deepEqual(h.alDespacho, { desde: '2026-12-01', dias: 13 });
  // Sin orden, una decisión del mismo día se toma como posterior: no se afirma que sigue al despacho.
  assert.equal(hitosProceso([{ nombre: 'Al despacho', fecha: '2026-12-01' }, { nombre: 'Auto', fecha: '2026-12-01' }], HOY).alDespacho, undefined);
});

test('sin decisiones: solo al despacho, o nada', () => {
  assert.deepEqual(hitosProceso([
    { nombre: 'Radicación de proceso', fecha: '2026-12-01' },
    { nombre: 'AL DESPACHO POR REPARTO', fecha: '2026-12-02' },
  ], HOY), { alDespacho: { desde: '2026-12-02', dias: 12 } });
  assert.deepEqual(hitosProceso([
    { nombre: 'Recepción memorial', fecha: '2026-12-01' },
    { nombre: 'Fijacion estado', fecha: '2026-12-02' },
  ], HOY), {});
  assert.deepEqual(hitosProceso([], HOY), {});
});

test('la última decisión es la más reciente aunque lleguen desordenadas', () => {
  const h = hitosProceso([
    { nombre: 'Auto admite demanda', fecha: '2026-03-10' },
    { nombre: 'Auto fija fecha audiencia', fecha: '2026-11-20' },
    { nombre: 'Fijacion estado', fecha: '2026-11-21' },
    { nombre: 'Auto requiere', fecha: '2026-06-01' },
  ], HOY);
  assert.deepEqual(h.ultimaDecision, { nombre: 'Auto fija fecha audiencia', fecha: '2026-11-20' });
});
