import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armarResumenCorreo, AVISO_PIE, RESERVA, type DatosResumenCorreo } from './resumen-correo.js';

// Martes 15 de diciembre de 2026; el día hábil anterior es el lunes 14.
const RAD = '11001310300420260012300';
const RAD_RES = '11001311000120260004500'; // familia: con reserva

function datos(cambios: Partial<DatosResumenCorreo> = {}): DatosResumenCorreo {
  return {
    hoy: '2026-12-15', desde: '2026-12-14',
    conteos: { sinRevisar: 4, urgentes: 1 },
    novedades: [
      { reservado: false, tipo: 'Auto fija fecha audiencia', radicado: RAD, despacho: 'Juzgado 004 Civil del Circuito de Bogotá', fecha: '2026-12-14T00:00:00-05:00', url: 'https://consultaprocesos.ramajudicial.gov.co/x', fuente: 'CPNU' },
      { reservado: true, tipo: RESERVA, radicado: RAD_RES, despacho: 'Juzgado 001 de Familia de Bogotá', fecha: '2026-12-14T00:00:00-05:00', url: 'https://consultaprocesos.ramajudicial.gov.co/reservado', fuente: 'CPNU' },
    ],
    fechas: [
      { reservado: false, tipo: 'audiencia', fecha: '2026-12-16T09:00:00-05:00', radicado: RAD, despacho: 'Juzgado 004 Civil del Circuito de Bogotá', detalle: 'Audiencia inicial' },
      { reservado: false, tipo: 'enlace', fecha: '2026-12-18', radicado: RAD, despacho: 'Juzgado 004 Civil del Circuito de Bogotá' },
      { reservado: false, tipo: 'tarea', fecha: '2026-12-14', radicado: RAD, despacho: 'Juzgado 004 Civil del Circuito de Bogotá' },
      { reservado: true, tipo: 'audiencia', fecha: '2026-12-17T10:00:00-05:00', radicado: RAD_RES, despacho: 'Juzgado 001 de Familia de Bogotá', detalle: 'Audiencia de conciliación' },
    ],
    revision: { enCurso: false, ultima: '2026-12-15T11:20:00Z', noRevisadas: [], procesosSinRevisar: 0 },
    urlApp: 'https://litigo.ejemplo.co/bandeja',
    urlBaja: 'https://litigo.ejemplo.co/api/baja/abc',
    ...cambios,
  };
}

test('asunto con metadatos: conteos, sin radicados ni nombres', () => {
  const r = armarResumenCorreo(datos());
  assert.equal(r.asunto, 'LitiGO · 2 novedades, 2 audiencias esta semana, 1 enlace por vencer y 1 tarea con fecha');
  assert.ok(!r.asunto.includes(RAD));
});

test('proceso con reserva: "Proceso con reserva" sin radicado, despacho, fecha, tipo ni enlace', () => {
  const r = armarResumenCorreo(datos());
  for (const cuerpo of [r.html, r.texto]) {
    assert.ok(cuerpo.includes(RESERVA));
    assert.ok(!cuerpo.includes(RAD_RES), 'radicado reservado');
    assert.ok(!cuerpo.includes('20260004500'), 'radicado reservado corto');
    assert.ok(!/familia/i.test(cuerpo), 'despacho reservado');
    assert.ok(!cuerpo.includes('conciliación'), 'tipo de audiencia reservada');
    assert.ok(!cuerpo.includes('/reservado'), 'enlace reservado');
  }
  assert.equal(r.conteos.reservados, 2);
});

test('lo no reservado lleva tipo, radicado, despacho, fecha oficial y enlace a la fuente', () => {
  const r = armarResumenCorreo(datos());
  assert.ok(r.texto.includes('Auto fija fecha audiencia'));
  assert.ok(r.texto.includes('110013103004-2026-00123-00'));
  assert.ok(r.texto.includes('Juzgado 004 Civil del Circuito de Bogotá'));
  assert.match(r.texto, /Fecha oficial: lun,? 14 de dic · CPNU/);
  assert.ok(r.html.includes('href="https://consultaprocesos.ramajudicial.gov.co/x"'));
});

test('rótulos de la cadencia para audiencias, enlaces y tareas', () => {
  const r = armarResumenCorreo(datos());
  assert.ok(r.texto.includes('Audiencia mañana'), r.texto);
  assert.ok(r.texto.includes('El enlace vence en 3 días'), r.texto);
  assert.ok(r.texto.includes('Tarea vencida'), r.texto);
});

test('sin nombres: el armado no recibe ni muestra partes, anotaciones ni títulos de tareas', () => {
  const d = datos();
  // Aunque un tipo de actuación trajera un nombre, el armado solo muestra lo que recibe: el filtro está en los datos.
  const r = armarResumenCorreo(d);
  assert.ok(!/demandante|demandado|anotaci[oó]n/i.test(r.texto));
  assert.ok(!/Tarea ·.*:/.test(r.texto));
});

test('fuente que no respondió: dice "hoy no se revisó", nunca "sin novedades"', () => {
  const r = armarResumenCorreo(datos({
    novedades: [], fechas: [],
    revision: { enCurso: false, ultima: '2026-12-15T11:20:00Z', noRevisadas: [{ fuente: 'CPNU', procesos: 3 }], procesosSinRevisar: 0 },
  }));
  assert.match(r.texto, /hoy no se revisó CPNU \(3 procesos\)/i);
  assert.equal(r.asunto, 'LitiGO · Hoy no se revisó CPNU');
  for (const cuerpo of [r.html, r.texto, r.asunto]) {
    assert.ok(!/sin novedades|nada nuevo|no llegaron novedades/i.test(cuerpo), cuerpo);
  }
});

test('revisión de hoy completa y sin nada: "Nada nuevo" está permitido', () => {
  const r = armarResumenCorreo(datos({ novedades: [], fechas: [] }));
  assert.match(r.asunto, /^LitiGO · Nada nuevo desde el lunes/);
  assert.ok(r.texto.includes('Hoy respondieron todas las fuentes.'));
});

test('la revisión de la mañana aún no corrió: lo dice y usa la última terminada', () => {
  const r = armarResumenCorreo(datos({
    revision: { enCurso: false, ultima: '2026-12-14T18:50:00Z', noRevisadas: [{ fuente: 'SAMAI', procesos: 1 }], procesosSinRevisar: 2 },
  }));
  assert.ok(r.texto.includes('La revisión de hoy todavía no ha corrido'), r.texto);
  assert.ok(r.texto.includes('Ayer no se revisó SAMAI (1 proceso).'), r.texto);
  assert.ok(r.texto.includes('Ayer no se revisaron 2 procesos en ninguna fuente.'), r.texto);
});

test('sin ninguna revisión terminada no se afirma que no haya novedades', () => {
  const r = armarResumenCorreo(datos({ novedades: [], fechas: [], revision: { enCurso: false, ultima: null, noRevisadas: [], procesosSinRevisar: 0 } }));
  assert.ok(r.texto.includes('no se puede decir que no haya novedades'));
  assert.ok(!/nada nuevo|no llegaron novedades/i.test(r.asunto + r.texto));
});

test('pie: aviso informativo, enlace para abrir LitiGO y enlace de baja', () => {
  const r = armarResumenCorreo(datos());
  assert.ok(r.html.includes(AVISO_PIE) && r.texto.includes(AVISO_PIE));
  assert.ok(r.html.includes('href="https://litigo.ejemplo.co/bandeja"'));
  assert.ok(r.html.includes('href="https://litigo.ejemplo.co/api/baja/abc"'));
  assert.ok(r.texto.includes('https://litigo.ejemplo.co/api/baja/abc'));
  assert.ok(r.html.startsWith('<!DOCTYPE html>') && r.html.includes('lang="es"'));
});

test('escapa HTML y descarta enlaces que no son web', () => {
  const r = armarResumenCorreo(datos({
    novedades: [{ reservado: false, tipo: '<script>x</script>', radicado: RAD, despacho: 'D & D', fecha: '2026-12-14', url: 'javascript:alert(1)', fuente: 'CPNU' }],
  }));
  assert.ok(!r.html.includes('<script>'));
  assert.ok(r.html.includes('&lt;script&gt;'));
  assert.ok(r.html.includes('D &amp; D'));
  assert.ok(!r.html.includes('javascript:'));
});

test('muchas novedades: se listan 25 y se dice cuántas más hay', () => {
  const n = datos().novedades[0];
  const r = armarResumenCorreo(datos({ novedades: Array.from({ length: 30 }, () => n) }));
  assert.equal(r.conteos.novedades, 30);
  assert.ok(r.texto.includes('Y 5 novedades más en LitiGO.'));
});
