import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descargarPdf, esPdfOficial, fuenteDe, ProvidenciaNoDisponible, textoDeProvidencia } from './providencia.js';

/** Un PDF mínimo de una página con las líneas dadas (texto inventado). */
function pdfDePrueba(lineas: string[]): Uint8Array {
  const flujo = `BT /F1 11 Tf 40 800 Td 14 TL ${lineas.map((l) => `(${l.replace(/[()\\]/g, '\\$&')}) '`).join(' ')} ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((o, i) => { offsets.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, 'latin1'));
}

const PUB = 'https://publicacionesprocesales.ramajudicial.gov.co/documents/1/2/auto.pdf/abc';
const CPNU = 'https://consultaprocesos.ramajudicial.gov.co:448/api/v2/Descarga/Documento/123';

const respuesta = (cuerpo: Uint8Array | string, estado = 200, cabeceras: Record<string, string> = {}) =>
  new Response(typeof cuerpo === 'string' ? cuerpo : Buffer.from(cuerpo), { status: estado, headers: cabeceras });

test('solo acepta los hosts de Publicaciones Procesales y la CPNU, por https', () => {
  assert.equal(fuenteDe(PUB), 'publicaciones');
  assert.equal(fuenteDe(CPNU), 'cpnu');
  assert.equal(fuenteDe('http://publicacionesprocesales.ramajudicial.gov.co/x.pdf'), null);
  assert.equal(fuenteDe('https://publicacionesprocesales.ramajudicial.gov.co.example.org/x.pdf'), null);
  assert.equal(fuenteDe('https://example.org/x.pdf'), null);
  assert.equal(fuenteDe('no es url'), null);
  assert.ok(esPdfOficial(PUB));
  assert.ok(esPdfOficial(CPNU));
  assert.ok(!esPdfOficial('https://publicacionesprocesales.ramajudicial.gov.co/web/publicaciones-procesales/inicio'));
  assert.ok(!esPdfOficial(null));
});

test('no pide nada fuera de la lista ni sigue redirecciones a otro host', async () => {
  let pedidos = 0;
  const pedir = (async () => { pedidos++; return respuesta('', 302, { location: 'https://example.org/otro.pdf' }); }) as unknown as typeof fetch;
  await assert.rejects(descargarPdf('https://example.org/x.pdf', pedir));
  assert.equal(pedidos, 0);
  await assert.rejects(descargarPdf(PUB, pedir), ProvidenciaNoDisponible);
  assert.equal(pedidos, 1);
});

test('rechaza lo que no es PDF, los errores HTTP y lo que pasa de 15 MB', async () => {
  await assert.rejects(descargarPdf(PUB, (async () => respuesta('<html>')) as unknown as typeof fetch), /no es un PDF/);
  await assert.rejects(descargarPdf(PUB, (async () => respuesta('', 404)) as unknown as typeof fetch), /HTTP 404/);
  const grande = new Uint8Array(16 * 1024 * 1024);
  await assert.rejects(descargarPdf(PUB, (async () => respuesta(grande)) as unknown as typeof fetch), /15 MB/);
});

test('extrae el texto del PDF y lo devuelve con los nombres tapados', async () => {
  const pdf = pdfDePrueba(['RESUELVE: FIJAR audiencia inicial el 5 de marzo de 2027 a las 9:00 a. m.', 'Comparece el senor Ernesto Valderrama.']);
  const pedir = (async () => respuesta(pdf)) as unknown as typeof fetch;
  const texto = await textoDeProvidencia(CPNU, ['Ernesto Valderrama'], pedir);
  assert.match(texto, /5 de marzo de 2027/);
  assert.ok(!/Valderrama/.test(texto), texto);
});
