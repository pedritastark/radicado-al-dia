import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accionesPara, armarBorradores, borrador, destinatario, faltantes, mailto, urlGmail, type MensajeParaResponder } from './respuestas.js';

const DOMINIOS = ['cendoj.ramajudicial.gov.co', 'deaj.ramajudicial.gov.co', 'consejodeestado.gov.co', 'notificacionesrj.gov.co'];
const cita: MensajeParaResponder = {
  tipo: 'citacion_audiencia', radicado: '11001310300420260012300', fecha: '2026-12-10T20:20:00.000Z',
  audiencia: '2026-12-17T09:00:00-05:00', conSala: false,
};

test('qué respuestas se ofrecen según el correo', () => {
  assert.deepEqual(accionesPara(cita), ['confirmar_recibo', 'confirmar_asistencia', 'pedir_enlace_audiencia', 'enviar_datos_contacto']);
  assert.deepEqual(accionesPara({ ...cita, conSala: true }), ['confirmar_recibo', 'confirmar_asistencia', 'enviar_datos_contacto']);
  assert.deepEqual(accionesPara({ ...cita, tipo: 'expediente_compartido' }), ['confirmar_recibo', 'pedir_enlace_expediente']);
  // En lo contencioso el acceso se pide por la ventanilla de SAMAI, no por correo
  assert.deepEqual(accionesPara({ ...cita, tipo: 'notificacion_providencia', radicado: '25899333300220260034600' }), ['confirmar_recibo']);
  // Lo de fondo lo responde la abogada
  assert.deepEqual(accionesPara({ ...cita, tipo: 'requerimiento' }), []);
  assert.deepEqual(accionesPara({ ...cita, tipo: 'acuse' }), []);
  assert.deepEqual(accionesPara({ ...cita, tipo: 'otro' }), []);
});

test('el destinatario es solo el remitente oficial o el correo del despacho', () => {
  assert.equal(destinatario('Despacho.Prueba04@cendoj.ramajudicial.gov.co', null, DOMINIOS), 'despacho.prueba04@cendoj.ramajudicial.gov.co');
  // Un remitente que no es de la Rama nunca es destinatario; tampoco un buzón que solo envía
  assert.equal(destinatario('citaciones@citaciones-judiciales.example', null, DOMINIOS), null);
  assert.equal(destinatario('juzgado@cendoj.ramajudicial.gov.co.example', null, DOMINIOS), null);
  assert.equal(destinatario('samai@notificacionesrj.gov.co', null, DOMINIOS), null);
  assert.equal(destinatario('no-reply@cendoj.ramajudicial.gov.co', 'j04cctobta@cendoj.ramajudicial.gov.co', DOMINIOS), 'j04cctobta@cendoj.ramajudicial.gov.co');
  assert.equal(destinatario('notificaciones1siugj@deaj.ramajudicial.gov.co', 'otro@gmail.com', DOMINIOS, ['notificaciones1siugj@deaj.ramajudicial.gov.co']), null);
  assert.equal(destinatario(null, 'j04 cctobta@cendoj.ramajudicial.gov.co', DOMINIOS), null);
  assert.deepEqual(armarBorradores(cita, { despacho: null, nombre: null, correo: 'a@b.co' }, null), []);
});

test('el borrador lleva lo que consta y lo desconocido entre corchetes', () => {
  const { asunto, cuerpo } = borrador('confirmar_asistencia', cita, { despacho: 'JUZGADO 004 CIVIL DEL CIRCUITO DE BOGOTÁ', nombre: 'Laura Gómez', correo: 'abogada@ejemplo.co' });
  assert.equal(asunto, 'Confirmación de asistencia a audiencia · Rad. 11001-31-03-004-2026-00123-00');
  assert.match(cuerpo, /^Señores Juzgado 004 Civil del Circuito de Bogotá:/);
  assert.match(cuerpo, /17 de diciembre de 2026 a las 9:00/);
  assert.deepEqual(faltantes(cuerpo), ['[número de tarjeta profesional]']);

  const sinDatos = borrador('pedir_enlace_audiencia', { ...cita, audiencia: null }, { despacho: null, nombre: null, correo: 'abogada@ejemplo.co' });
  assert.deepEqual(faltantes(sinDatos.cuerpo), ['[nombre del despacho]', '[fecha y hora de la audiencia]', '[su nombre]', '[número de tarjeta profesional]']);
  const soloFecha = borrador('confirmar_asistencia', { ...cita, audiencia: '2026-12-17' }, { despacho: null, nombre: 'L', correo: 'a@b.co' });
  assert.match(soloFecha.cuerpo, /17 de diciembre de 2026 a las \[hora\]/);
  const contacto = borrador('enviar_datos_contacto', cita, { despacho: null, nombre: 'L', correo: 'abogada@ejemplo.co' });
  assert.match(contacto.cuerpo, /Correo electrónico: abogada@ejemplo\.co\nTeléfono: \[teléfono de contacto\]/);
});

test('se entrega como enlace de redacción de Gmail y mailto; la app no envía', () => {
  const g = new URL(urlGmail('j04@cendoj.ramajudicial.gov.co', 'Asunto · Rad. 1', 'Línea 1\nLínea 2', 'abogada@gmail.com'));
  assert.equal(g.origin + g.pathname, 'https://mail.google.com/mail/');
  assert.equal(g.searchParams.get('view'), 'cm');
  assert.equal(g.searchParams.get('to'), 'j04@cendoj.ramajudicial.gov.co');
  assert.equal(g.searchParams.get('su'), 'Asunto · Rad. 1');
  assert.equal(g.searchParams.get('body'), 'Línea 1\nLínea 2');
  assert.equal(g.searchParams.get('authuser'), 'abogada@gmail.com');
  assert.equal(mailto('j04@cendoj.ramajudicial.gov.co', 'Hola', 'a\nb'), 'mailto:j04@cendoj.ramajudicial.gov.co?subject=Hola&body=a%0D%0Ab');

  const b = armarBorradores(cita, { despacho: null, nombre: 'L', correo: 'a@b.co' }, 'j04@cendoj.ramajudicial.gov.co');
  assert.deepEqual(b.map((x) => x.accion), accionesPara(cita));
  assert.ok(b.every((x) => x.para === 'j04@cendoj.ramajudicial.gov.co' && x.gmail.startsWith('https://mail.google.com/mail/?view=cm') && x.mailto.startsWith('mailto:')));
});
