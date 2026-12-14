// Pruebas del emparejamiento decisión → estado → providencia. Correr con: npx tsx --test src/domain/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combinarEnlaces, enlaceParaApi, enlazarProvidencia, esDecision, esFijacionEstado, fijacionDe, type ActuacionEnlazable } from './enlace-providencia.js';
import { armarPublicacion, type Publicacion } from './publicaciones.js';

const RAD = '11001310300420260012300'; // año 2026, consecutivo 123
const CPNU = 'https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion';
const PDF_CPNU = 'https://consultaprocesos.ramajudicial.gov.co:448/api/v2/Descarga/Documento/1';
const busqueda = (f: string) => `https://publicaciones/busqueda?fecha=${f}`;
const opciones = { radicado: RAD, enlaceBusqueda: busqueda };

const act = (orden: number, fecha: string, tipo: string, extra: Partial<ActuacionEnlazable> = {}): ActuacionEnlazable =>
  ({ idExterno: String(orden), orden, fecha, tipo, urlFuente: CPNU, ...extra });

function estado(id: string, fecha: string, titulo: string, archivos: string[], tipo = 'Notificaciones por Estados'): Publicacion {
  return armarPublicacion({ id, fecha, tipo, url: `https://publicaciones/estado/${id}`, titulo }, archivos.map((n, i) => ({ nombre: n, url: `https://publicaciones/${id}/${i}.pdf` })));
}

test('clasifica decisiones y fijaciones como las escribe la CPNU', () => {
  assert.ok(esDecision('Auto fija fecha audiencia'));
  assert.ok(esDecision('AUTO INADMITE  AUTO NO AVOCA'));
  assert.ok(esDecision('Sentencia'));
  assert.ok(!esDecision('Al despacho'));
  assert.ok(!esDecision('Fijacion estado'));
  assert.ok(esFijacionEstado('Fijacion Estado'));
  assert.ok(esFijacionEstado('Fijación de estados'));
  assert.ok(!esFijacionEstado('Recepción memorial'));
});

test('la decisión se une a la primera fijación registrada después, no por fecha', () => {
  const lista = [
    act(1, '2026-08-06', 'Auto requiere'),
    act(2, '2026-08-07', 'Auto decreta pruebas'),
    act(3, '2026-08-09', 'Fijacion estado', { terminoRegistrado: { inicio: '2026-08-10', fin: '2026-08-10' } }),
    act(4, '2026-08-20', 'Fijacion estado'),
  ];
  assert.equal(fijacionDe(lista[0], lista)?.orden, 3);
  assert.equal(fijacionDe(lista[1], lista)?.orden, 3); // varias decisiones, un mismo estado
  assert.equal(fijacionDe(lista[3], lista), null);
});

test('estado y providencia desde Publicaciones, aunque la fecha de publicación sea otra', () => {
  const lista = [
    act(5, '2026-12-03', 'Auto fija fecha audiencia', { documentos: [PDF_CPNU] }),
    act(6, '2026-12-03', 'Fijacion estado', { terminoRegistrado: { inicio: '2026-12-04', fin: '2026-12-04' } }),
  ];
  // Publicado el 3, estado del 4 (caso real del Juzgado 4 Civil del Circuito de Bogotá).
  const pubs = [
    estado('a', '2026-12-03', 'Notificación por Estado No.100 de 04 de diciembre de 2026', ['2026-00123 AutoFijaFecha.pdf', '2024-392AutoRequiere.pdf']),
    estado('b', '2026-12-03', 'Traslado No. 20', ['2026-00123 Traslado.pdf'], 'Traslados'),
  ];
  const r = enlazarProvidencia(lista[0], lista, pubs, opciones);
  assert.deepEqual(r.estado, { fecha: '2026-12-04', numero: '100', enlace: 'https://publicaciones/estado/a', publicado: true });
  assert.deepEqual(r.providencia, { fecha: '2026-12-03', enlace: 'https://publicaciones/a/0.pdf', fuente: 'publicaciones' });
  // A la API solo van fecha, número y enlace.
  assert.deepEqual(enlaceParaApi(r).estadoNotificacion, { fecha: '2026-12-04T00:00:00-05:00', numero: '100', enlace: 'https://publicaciones/estado/a' });
});

test('si el estado no trae el archivo del proceso, la providencia sale de la CPNU', () => {
  const lista = [act(1, '2026-12-03', 'Auto requiere', { documentos: [PDF_CPNU] }), act(2, '2026-12-03', 'Fijacion estado', { terminoRegistrado: { inicio: '2026-12-04', fin: null } })];
  const pubs = [estado('a', '2026-12-04', 'Notificación por Estado No. 7 de 04 de diciembre de 2026', ['2025-00999 Auto.pdf'])];
  const r = enlazarProvidencia(lista[0], lista, pubs, opciones);
  assert.equal(r.estado?.numero, '7');
  assert.deepEqual(r.providencia, { fecha: '2026-12-03', enlace: PDF_CPNU, fuente: 'cpnu' });
});

test('varios archivos del proceso: el del mismo tipo; si no se sabe cuál, la CPNU', () => {
  const lista = [act(1, '2026-12-03', 'Auto que rechaza', { documentos: [PDF_CPNU] }), act(2, '2026-12-04', 'Fijacion estado')];
  const pubs = [estado('a', '2026-12-04', 'Notificación por Estado No. 8 de 04 de diciembre de 2026', ['2026-123 AutoAdmite.pdf', '2026-123 AutoRechaza.pdf'])];
  assert.equal(enlazarProvidencia(lista[0], lista, pubs, opciones).providencia?.enlace, 'https://publicaciones/a/1.pdf');
  const otra = [act(1, '2026-12-03', 'Auto requiere', { documentos: [PDF_CPNU] }), lista[1]];
  assert.equal(enlazarProvidencia(otra[0], otra, pubs, opciones).providencia?.fuente, 'cpnu');
  const sinCpnu = [act(1, '2026-12-03', 'Auto requiere'), lista[1]];
  const r = enlazarProvidencia(sinCpnu[0], sinCpnu, pubs, opciones);
  assert.equal(r.providencia, undefined); // ante la duda, ninguno
  assert.equal(r.estado?.numero, '8');
});

test('Publicaciones falló (null): estado con la fecha de la fijación y enlace a la búsqueda oficial; PDF de la CPNU', () => {
  const lista = [act(1, '2026-12-03', 'Auto requiere', { documentos: [PDF_CPNU] }), act(2, '2026-12-04', 'Fijacion estado')];
  const r = enlazarProvidencia(lista[0], lista, null, opciones);
  assert.deepEqual(r.estado, { fecha: '2026-12-04', enlace: busqueda('2026-12-04') });
  assert.equal(r.providencia?.fuente, 'cpnu');
});

test('sin fijación, o con una lejana que no es la suya, no hay estado', () => {
  const sola = [act(1, '2026-12-03', 'Auto requiere', { documentos: [PDF_CPNU] })];
  assert.deepEqual(enlazarProvidencia(sola[0], sola, [], opciones), { providencia: { fecha: '2026-12-03', enlace: PDF_CPNU, fuente: 'cpnu' } });
  const lejana = [act(1, '2026-03-02', 'Auto admite demanda'), act(2, '2026-12-10', 'Fijacion estado')];
  assert.deepEqual(enlazarProvidencia(lejana[0], lejana, [], opciones), {});
  const memorial = [act(1, '2026-12-03', 'Recepción memorial'), act(2, '2026-12-04', 'Fijacion estado')];
  assert.deepEqual(enlazarProvidencia(memorial[0], memorial, [], opciones), {});
});

test('antes del 14 de mayo de 2024 el estado no está en Publicaciones: se enlaza la CPNU', () => {
  const lista = [act(1, '2024-03-01', 'Auto requiere'), act(2, '2024-03-04', 'Fijacion estado')];
  assert.deepEqual(enlazarProvidencia(lista[0], lista, null, opciones).estado, { fecha: '2024-03-04', enlace: CPNU });
});

test('estado sin fecha propia: vale la publicación cercana si trae el archivo del proceso', () => {
  const lista = [act(1, '2026-12-03', 'Auto requiere'), act(2, '2026-12-04', 'Fijacion estado')];
  const pubs = [estado('a', '2026-12-07', 'Estados del despacho', ['2026-00123Auto.pdf'])];
  assert.equal(enlazarProvidencia(lista[0], lista, pubs, opciones).providencia?.enlace, 'https://publicaciones/a/0.pdf');
  const lejos = [estado('a', '2026-12-15', 'Estados del despacho', ['2026-00123Auto.pdf'])];
  assert.equal(enlazarProvidencia(lista[0], lista, lejos, opciones).estado?.publicado, undefined);
});

test('lo hallado en Publicaciones no se pierde si en otra corrida solo respondió la CPNU', () => {
  const bueno = { estado: { fecha: '2026-12-04', numero: '100', enlace: 'e', publicado: true }, providencia: { fecha: '2026-12-03', enlace: 'p', fuente: 'publicaciones' as const } };
  const soloCpnu = { estado: { fecha: '2026-12-04', enlace: 'b' }, providencia: { fecha: '2026-12-03', enlace: 'c', fuente: 'cpnu' as const } };
  assert.deepEqual(combinarEnlaces(bueno, soloCpnu), bueno);
  assert.deepEqual(combinarEnlaces(soloCpnu, bueno), bueno);
  assert.deepEqual(combinarEnlaces(null, soloCpnu), soloCpnu);
});
