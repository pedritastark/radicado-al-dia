// Pruebas de la lectura de Publicaciones Procesales. Correr con: npx tsx --test src/domain/*.test.ts
// Los nombres de archivo son inventados con los formatos reales (sin nombres de personas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarPublicacion, datosDelTitulo, esEstadoPublicado, fechaEnTexto, leerDatosEstado, menciona, referencias } from './publicaciones.js';

const RAD = '17001310300620240017500'; // juzgado 006, año 2024, consecutivo 175, instancia 00

test('ubica el proceso en todos los formatos de nombre de archivo', () => {
  const formatos = [
    '2024-00175 Auto.pdf', '2024 00175 Auto.pdf', '202400175Auto.pdf', '2024-175Auto.pdf', '2024_175 auto.pdf', '2024.00175.pdf',
    'Ord202400175Auto.pdf', '006-2024-175Auto.pdf', '17001310300620240017500.pdf', '170013103006202400175 Auto.pdf',
    '20240017500.pdf', 'Rad 2024-00175-00 Auto.pdf',
  ];
  for (const f of formatos) assert.ok(menciona(referencias(f), RAD), f);
});

test('no confunde otros procesos, fechas ni otros juzgados', () => {
  const ajenos = [
    '2024-00176 Auto.pdf', '2024-1750 Auto.pdf', '2025-00175 Auto.pdf', '2024-12-11 Estado.pdf', '12024001750.pdf',
    '007-2024-175Auto.pdf', '17001310300720240017500.pdf', '2024001751.pdf',
  ];
  for (const f of ajenos) assert.ok(!menciona(referencias(f), RAD), f);
});

test('lee número y fecha del estado en el título', () => {
  assert.deepEqual(datosDelTitulo('Notificación por Estado No.100 de 04 de diciembre de 2026'), { numero: '100', fecha: '2026-12-04' });
  assert.deepEqual(datosDelTitulo('Notificación por Estado No. 101 de 11 de diciembre de 2026'), { numero: '101', fecha: '2026-12-11' });
  assert.deepEqual(datosDelTitulo('Estado 134 del 20240806'), { numero: '134', fecha: '2024-08-06' });
  assert.deepEqual(datosDelTitulo('Traslado'), { numero: null, fecha: null });
  assert.equal(fechaEnTexto('06 nov 2026'), '2026-11-06');
  assert.equal(fechaEnTexto('31 de febrero de 2026'), null);
});

test('lee número y fecha del estado en el detalle (formato real del portal, 13 dic 2026)', () => {
  const html = `<div class="detalle-publicacion-ep"><h2>Notificación por Estado No. 100 de 04 de diciembre de 2026 </h2>
    <div class="col-md-12 px-0 datos"> <div class="datosTitle"><b>Estado No.</b></div> <div class="datosDescription"> <p>100</p> </div> </div>
    <div class="col-md-12 px-0 datos"> <div class="datosTitle"><b>Fecha de publicación</b></div> <div class="datosDescription"> <p>03 dic 2026</p> </div> </div>
    <div class="col-md-12 px-0 datos"> <div class="datosTitle"><b>Fecha de Estado Electrónico</b></div> <div class="datosDescription"> <p>04 dic 2026</p> </div> </div>`;
  assert.deepEqual(leerDatosEstado(html), { numero: '100', fecha: '2026-12-04' });
  assert.deepEqual(leerDatosEstado('<div>sin datos</div>'), { numero: null, fecha: null });
});

test('distingue estados de traslados', () => {
  assert.ok(esEstadoPublicado('Notificaciones por Estados'));
  assert.ok(!esEstadoPublicado('Traslados'));
  assert.ok(!esEstadoPublicado('', 'Traslado del recurso de reposición'));
  const p = armarPublicacion(
    { id: '1', fecha: '2026-12-03', tipo: 'Notificaciones por Estados', url: 'https://x/estado', titulo: 'Notificación por Estado No.100 de 04 de diciembre de 2026' },
    [{ nombre: '2024-175Auto.pdf', url: 'https://x/a.pdf' }],
    { numero: null, fecha: null },
  );
  assert.equal(p.esEstado, true);
  assert.equal(p.numero, '100');
  assert.equal(p.fechaEstado, '2026-12-04');
  // Nada del nombre del archivo queda en lo que se guarda, salvo año-consecutivo y un tipo genérico.
  assert.ok(!JSON.stringify(p).includes('2024-175Auto'));
});
