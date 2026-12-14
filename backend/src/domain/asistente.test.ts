import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrarRespuesta, frasesConocidas, materialDelCaso, pedidoPregunta, ProcesoReservado, ESQUEMA, type DatosCaso } from './asistente.js';
import type { Evento } from './tipos.js';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const AUD = '33333333-3333-4333-8333-333333333333';

const evento = (id: string, titulo: string, fecha: string, extra: Partial<Evento> = {}): Evento => ({
  id, radicado: '11001310300120240012300', fuente: 'cpnu', categoria: 'providencia', titulo, fecha,
  urlFuente: 'https://consultaprocesos.ramajudicial.gov.co/x', destacado: false, notificadoAUsted: false,
  terminoRegistrado: null, visto: false, ...extra,
});

const caso = (cambios: Partial<DatosCaso['proceso']> = {}): DatosCaso => ({
  proceso: {
    radicado: '11001310300120240012300', despacho: 'Juzgado 001 Civil del Circuito de Bogotá', ciudad: 'Bogotá D.C.',
    jurisdiccion: 'ordinaria', clase: 'Verbal', reservado: false, ...cambios,
  },
  eventos: [
    evento(ID1, 'AUTO FIJA FECHA AUDIENCIA', '2026-12-01', { terminoRegistrado: { inicio: '2026-12-02', fin: '2026-12-10' } }),
    // Un tipo de actuación que se coló con nombre: no debe viajar
    evento(ID2, 'Notificación al señor Pedro Pérez Gómez', '2026-11-20'),
  ],
  audiencias: [{ id: AUD, radicado: '11001310300120240012300', fechaHora: '2026-12-17T09:00:00-05:00', tipo: 'Audiencia inicial', enlace: 'https://teams.example/x', fuente: 'correo' }],
  accesos: [],
  memoriales: [],
  cobertura: [{ radicado: '11001310300120240012300', fuente: 'cpnu', dia: '2026-12-14', estado: 'fallo', detalle: null }],
});

test('el material lleva metadatos y nada de anotaciones, nombres ni datos de la cuenta', () => {
  const { texto, citables } = materialDelCaso(caso());
  assert.ok(texto.startsWith('<caso>') && texto.endsWith('</caso>'));
  assert.ok(!/anotaci/i.test(texto), 'no hay campo de anotación');
  assert.ok(!/p[eé]rez|pedro|g[oó]mez/i.test(texto), texto);
  assert.ok(!/correo_usuario|usuario/i.test(texto));
  assert.ok(texto.includes('[PARTE]'));
  const datos = JSON.parse(texto.slice('<caso>\n'.length, -'\n</caso>'.length));
  assert.equal(datos.proceso.radicado, '11001310300120240012300');
  assert.equal(datos.proceso.ciudad, 'Bogotá');
  assert.equal(datos.proceso.fuente_de_las_actuaciones, 'CPNU');
  assert.equal(datos.fuentes_hoy.CPNU, 'falló');
  assert.equal(datos.actuaciones[0].termino_registrado.nota, 'registrado por el despacho');
  assert.equal(datos.actuaciones[0].enlace, 'https://consultaprocesos.ramajudicial.gov.co/x');
  assert.deepEqual([...citables.keys()].sort(), [ID1, ID2, AUD].sort());
});

test('fuente sin fila de hoy: "no se revisó hoy", nunca "sin novedades"', () => {
  const d = { ...caso(), cobertura: [] };
  const datos = JSON.parse(materialDelCaso(d).texto.slice(7, -8));
  assert.equal(datos.fuentes_hoy.CPNU, 'no se revisó hoy');
});

test('un proceso reservado (o de familia) no arma material', () => {
  assert.throws(() => materialDelCaso(caso({ reservado: true })), ProcesoReservado);
  assert.throws(() => materialDelCaso(caso({ despacho: 'Juzgado 002 de Familia de Bogotá' })), ProcesoReservado);
});

test('descarta párrafos sin cita o con ids inventados, y los cuenta', () => {
  const r = filtrarRespuesta({
    parrafos: [
      { texto: 'El 1 de diciembre el despacho registró AUTO FIJA FECHA AUDIENCIA.', citas: [ID1] },
      { texto: 'Hola, con gusto te ayudo.', citas: [] },
      { texto: 'Hay una sentencia favorable.', citas: ['99999999-9999-4999-8999-999999999999'] },
      { texto: 'Mezcla.', citas: ['inventado', ID2, ID2] },
      { texto: 42, citas: [ID1] },
      'basura',
    ],
    fueraDeAlcance: false, sinDatos: false,
  }, [ID1, ID2]);
  assert.equal(r.parrafos.length, 2);
  assert.equal(r.descartados, 4);
  assert.deepEqual(r.parrafos[1].citas, [ID2]);
  assert.equal(r.sinDatos, false);
});

test('sin párrafos válidos y sin motivo: sinDatos; fuera de alcance se respeta', () => {
  assert.equal(filtrarRespuesta({ parrafos: [{ texto: 'x', citas: ['otro'] }], fueraDeAlcance: false, sinDatos: false }, [ID1]).sinDatos, true);
  const f = filtrarRespuesta({ parrafos: [], fueraDeAlcance: true, sinDatos: false }, [ID1]);
  assert.equal(f.fueraDeAlcance, true);
  assert.equal(f.sinDatos, false);
  assert.equal(filtrarRespuesta(null, [ID1]).sinDatos, true);
});

test('el texto pasa por sinNombres, sin tapar lo que sale del material, y sin ids', () => {
  const d = caso();
  const r = filtrarRespuesta({
    parrafos: [{ texto: `El Juzgado 001 Civil del Circuito de Bogotá registró AUTO FIJA FECHA AUDIENCIA (${ID1}) a favor de Pedro Pérez.`, citas: [ID1] }],
    fueraDeAlcance: false, sinDatos: false,
  }, [ID1], frasesConocidas(d));
  const t = r.parrafos[0].texto;
  assert.ok(!/pedro|p[eé]rez/i.test(t), t);
  assert.ok(t.includes('Juzgado 001 Civil del Circuito de Bogotá'), t);
  assert.ok(t.includes('AUTO FIJA FECHA AUDIENCIA'), t);
  assert.ok(!t.includes(ID1), t);
});

test('la pregunta y lo anterior viajan como datos, no como turnos', () => {
  const c = pedidoPregunta('<caso>{}</caso>', '¿Qué pasó?', [{ pregunta: 'a', respuesta: 'b' }], '2026-12-14');
  assert.ok(c.includes('<conversacion_anterior>') && c.includes('<pregunta>\n¿Qué pasó?\n</pregunta>') && c.includes('Hoy es 2026-12-14.'));
});

test('el esquema cierra cada objeto', () => {
  assert.equal(ESQUEMA.additionalProperties, false);
  assert.equal(ESQUEMA.properties.parrafos.items.additionalProperties, false);
  assert.deepEqual([...ESQUEMA.required].sort(), ['fueraDeAlcance', 'parrafos', 'sinDatos']);
});
