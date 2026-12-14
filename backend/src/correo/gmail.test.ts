import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';

// Gmail contra un servidor FALSO (fastify en un puerto libre) y una base temporal. Nunca contra Google.
// La configuración se lee al importar: primero el entorno, luego los módulos.
const dir = mkdtempSync(join(tmpdir(), 'litigo-gmail-'));
Object.assign(process.env, {
  DB_PATH: join(dir, 'app.db'), MODO_DATOS: 'fixtures', CARPETA_CORREOS: join(dir, 'sin-correos'),
  GOOGLE_CLIENT_ID: 'cliente-prueba', GOOGLE_CLIENT_SECRET: 'secreto-prueba', TOKENS_LLAVE: randomBytes(32).toString('base64'),
  OAUTH_URL_BASE: 'http://localhost:3999', ANTHROPIC_API_KEY: '',
});
const gm = await import('./gmail.js');
const { db, nuevoId, ahora } = await import('../db/index.js');
const { buscarAhora, estadoGmail, borradoresDeMensaje } = await import('../servicios/gmail.js');
const { procesarBuzon } = await import('./procesar.js');
const { bandeja } = await import('../servicios/bandeja.js');
const { modeloSimulado } = await import('../connectors/claude.js');

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');
const RADICADO = '11001310300420260012300';
const DESPACHO = 'despacho.prueba04@cendoj.ramajudicial.gov.co';
const CUENTA = 'abogada.gmail@gmail.com';
const AUTENTICADO = 'mx.google.com; dkim=pass header.i=@cendoj.ramajudicial.gov.co; spf=pass smtp.mailfrom=despacho.prueba04@cendoj.ramajudicial.gov.co';
const SECRETO = 'FRASE-SECRETA-DEL-CUERPO';

const cab = (h: Record<string, string>) => Object.entries(h).map(([name, value]) => ({ name, value }));
const mensaje = (id: string, h: Record<string, string>, texto: string, extra: object[] = []) => ({
  id, internalDate: String(Date.parse('2026-12-12T15:00:00-05:00')),
  payload: {
    mimeType: 'multipart/mixed', headers: cab(h),
    parts: [
      { mimeType: 'multipart/alternative', parts: [
        { mimeType: 'text/plain', headers: cab({ 'Content-Type': 'text/plain; charset="UTF-8"' }), body: { data: b64(texto) } },
        { mimeType: 'text/html', body: { data: b64(`<p>${texto}</p>`) } },
      ] },
      ...extra,
    ],
  },
});
const ADJUNTO = { mimeType: 'application/pdf', filename: 'auto.pdf', body: { attachmentId: 'adj-1', size: 1000 } };
const MENSAJES = [
  mensaje('g-1', { From: `Juzgado 4 <${DESPACHO}>`, To: CUENTA, Subject: `Citación audiencia inicial proceso ${RADICADO}`, 'Authentication-Results': AUTENTICADO },
    `Se cita a audiencia inicial que se realizará el 17/12/2026 a las 9:00 a. m. Enlace: https://call.lifesizecloud.com/123456 ${SECRETO}`, [ADJUNTO]),
  // Las reglas no lo reconocen: lo lee la IA
  mensaje('g-2', { From: DESPACHO, To: CUENTA, Subject: `Comunicación proceso ${RADICADO}`, 'Authentication-Results': AUTENTICADO },
    `El señor Pedro Pérez Gómez solicitó aplazamiento. Se fija fecha para audiencia de conciliación el diecisiete (17) de diciembre de 2026 a las 9:00 a. m. ${SECRETO}`),
  // Suplantación: dice ser de la Rama, pero Gmail no lo autenticó
  mensaje('g-3', { From: DESPACHO, To: CUENTA, Subject: `Expediente compartido ${RADICADO}`, 'Authentication-Results': 'mx.google.com; spf=fail smtp.mailfrom=falso.example; dkim=none' },
    `Se comparte el expediente ${RADICADO}. Clave: abc12345 Enlace: https://falso.example/expediente`),
  // Reenviado por ella misma desde su cuenta
  mensaje('g-4', { From: CUENTA, To: CUENTA, Subject: `Fwd: Expediente compartido ${RADICADO}` },
    `---------- Forwarded message ---------\nDe: Juzgado <${DESPACHO}>\nDate: 1 dic 2026\n\nSe comparte el expediente del proceso ${RADICADO}. Clave temporal: Zq81xx Enlace: https://etbcsj.sharepoint.com/:f:/g/personal/exp123`),
  // Dirigido a otra persona: no se asigna a esta usuaria
  mensaje('g-5', { From: DESPACHO, To: 'otra.persona@gmail.com', Subject: `Citación audiencia de pruebas ${RADICADO}`, 'Authentication-Results': AUTENTICADO },
    'Se cita a audiencia de pruebas el 20/12/2026 a las 8:00 a. m.'),
];

// ---------- Servidor de Gmail falso ----------
const registro = { canjes: [] as Record<string, string>[], renovaciones: 0, revocados: [] as string[], adjuntos: 0, busquedas: [] as string[] };
let retirarPermiso = false;
const tokensValidos = new Set<string>();
const falso = Fastify();
falso.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, cuerpo, listo) => listo(null, Object.fromEntries(new URLSearchParams(String(cuerpo)))));
falso.post<{ Body: Record<string, string> }>('/token', async (req, rep) => {
  const b = req.body;
  if (b.client_id !== 'cliente-prueba' || b.client_secret !== 'secreto-prueba') return rep.code(401).send({ error: 'invalid_client' });
  if (b.grant_type === 'authorization_code') {
    registro.canjes.push(b);
    tokensValidos.add('acceso-1');
    return { access_token: 'acceso-1', expires_in: 3599, refresh_token: 'llave-renovacion-prueba', scope: `openid https://www.googleapis.com/auth/userinfo.email ${gm.ALCANCE}`, token_type: 'Bearer' };
  }
  if (b.grant_type === 'refresh_token') {
    if (retirarPermiso || b.refresh_token !== 'llave-renovacion-prueba') return rep.code(400).send({ error: 'invalid_grant' });
    registro.renovaciones++;
    tokensValidos.add('acceso-2');
    return { access_token: 'acceso-2', expires_in: 3599, scope: gm.ALCANCE };
  }
  return rep.code(400).send({ error: 'unsupported_grant_type' });
});
falso.post<{ Body: Record<string, string> }>('/revoke', async (req) => { registro.revocados.push(req.body.token); return {}; });
falso.addHook('preHandler', async (req, rep) => {
  if (!req.url.startsWith('/gmail/')) return;
  if (!tokensValidos.has(String(req.headers.authorization).replace('Bearer ', ''))) return rep.code(401).send({ error: 'unauthenticated' });
});
falso.get('/gmail/v1/users/me/profile', async () => ({ emailAddress: CUENTA }));
falso.get<{ Querystring: { q: string } }>('/gmail/v1/users/me/messages', async (req) => {
  registro.busquedas.push(req.query.q);
  return { messages: MENSAJES.map((m) => ({ id: m.id, threadId: m.id })), resultSizeEstimate: MENSAJES.length };
});
falso.get('/gmail/v1/users/me/messages/:id/attachments/:a', async () => { registro.adjuntos++; return {}; });
falso.get<{ Params: { id: string } }>('/gmail/v1/users/me/messages/:id', async (req, rep) => MENSAJES.find((m) => m.id === req.params.id) ?? rep.code(404).send({}));
await falso.listen({ port: 0, host: '127.0.0.1' });
const base = `http://127.0.0.1:${(falso.server.address() as { port: number }).port}`;
Object.assign(gm.urlsGoogle, { autorizar: `${base}/auth`, token: `${base}/token`, revocar: `${base}/revoke`, api: `${base}/gmail/v1/users/me` });

after(async () => { await falso.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });

const usuarioId = nuevoId();
db.prepare('INSERT INTO usuarios (id, correo, nombre, creado) VALUES (?,?,?,?)').run(usuarioId, 'abogada@ejemplo.co', 'Laura Gómez', ahora());

// ---------- Puras ----------

test('la llave de renovación se cifra con AES-256-GCM y no se abre con otra llave ni alterada', () => {
  const llave = randomBytes(32).toString('base64');
  const c = gm.cifrar('1//llave-de-renovacion', llave);
  assert.notEqual(c, gm.cifrar('1//llave-de-renovacion', llave)); // IV aleatorio
  assert.doesNotMatch(c, /llave-de-renovacion/);
  assert.equal(gm.descifrar(c, llave), '1//llave-de-renovacion');
  assert.throws(() => gm.descifrar(c, randomBytes(32).toString('base64')));
  const partes = c.split('.');
  partes[3] = b64(Buffer.from(Buffer.from(partes[3], "base64url").map((x, i) => (i === 0 ? x ^ 1 : x))));
  assert.throws(() => gm.descifrar(partes.join('.'), llave));
  assert.throws(() => gm.cifrar('x', Buffer.alloc(16).toString('base64'))); // llave de 16 bytes: no
});

test('la búsqueda pide 30 días, los dominios oficiales y los reenviados por ella', () => {
  assert.equal(gm.busquedaGmail(['cendoj.ramajudicial.gov.co', 'consejodeestado.gov.co']),
    'newer_than:30d (from:cendoj.ramajudicial.gov.co OR from:consejodeestado.gov.co OR (from:me (cendoj.ramajudicial.gov.co OR consejodeestado.gov.co)))');
});

test('un mensaje de Gmail se vuelve CorreoCrudo en memoria, sin adjuntos', () => {
  const latin1 = Buffer.from('Notificación de providencia', 'latin1');
  const c = gm.aCorreoCrudo({
    id: 'abc', internalDate: '1797000000000',
    payload: {
      mimeType: 'multipart/mixed',
      headers: cab({ From: '"Juzgado" <J04@Cendoj.Ramajudicial.gov.co>', To: 'A <abogada@gmail.com>, b@x.co', 'Delivered-To': 'oculta@gmail.com', Subject: 'Asunto', 'Authentication-Results': AUTENTICADO }),
      parts: [
        { mimeType: 'text/plain', headers: cab({ 'Content-Type': 'text/plain; charset=ISO-8859-1' }), body: { data: b64(latin1) } },
        { mimeType: 'text/html', body: { data: b64('<a href="https://samai.consejodeestado.gov.co/x?guid=1">Proceso</a>') } },
        { mimeType: 'text/plain', filename: 'anexo.txt', body: { attachmentId: 'z', data: b64('NO DEBE LEERSE') } },
      ],
    },
  });
  assert.equal(c.remitente, 'j04@cendoj.ramajudicial.gov.co');
  assert.deepEqual(c.destinatarios, ['abogada@gmail.com', 'b@x.co', 'oculta@gmail.com']);
  assert.equal(c.texto, 'Notificación de providencia');
  assert.deepEqual(c.enlaces, [{ url: 'https://samai.consejodeestado.gov.co/x?guid=1', texto: 'Proceso' }]);
  assert.equal(c.fecha, new Date(1797000000000).toISOString());
  assert.equal(c.origen, 'gmail');
  assert.equal(c.sinAutenticar, undefined);
  // Solo HTML: el texto sale sin etiquetas
  const h = gm.aCorreoCrudo({ id: 'h', payload: { mimeType: 'text/html', headers: cab({ From: 'x@gmail.com', To: 'y@gmail.com' }), body: { data: b64('<p>Hola</p><p>mundo</p>') } } });
  assert.match(h.texto, /Hola\s+mundo/);
  // Dice ser de la Rama sin autenticar
  const f = gm.aCorreoCrudo({ id: 'f', payload: { headers: cab({ From: DESPACHO, 'Authentication-Results': 'mx.google.com; spf=softfail smtp.mailfrom=otro.example' }), body: {} } });
  assert.equal(f.sinAutenticar, true);
  assert.throws(() => gm.aCorreoCrudo({ id: 'v', payload: { headers: [] } }));
});

test('el pase para conectar es de un solo uso', () => {
  const p = gm.crearPase(usuarioId);
  assert.equal(gm.usarPase(p), usuarioId);
  assert.equal(gm.usarPase(p), null);
  assert.equal(gm.usarPase('inventado'), null);
});

// ---------- Flujo completo contra el servidor falso ----------

test('conectar → buscar → tubería → propuestas de IA → borradores → renovar → desconectar', async () => {
  // 1. Consentimiento con PKCE y state propios
  const { url, automatico } = gm.urlConsentimiento(usuarioId, true);
  assert.equal(automatico, true);
  const u = new URL(url);
  assert.equal(u.searchParams.get('scope'), `openid email ${gm.ALCANCE}`);
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('prompt'), 'consent');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('redirect_uri'), 'http://localhost:3999/api/oauth/gmail/callback');
  const sinAuto = new URL(gm.urlConsentimiento(usuarioId, false).url);
  assert.equal(sinAuto.searchParams.get('access_type'), 'online');
  assert.equal(sinAuto.searchParams.get('prompt'), null);

  const state = u.searchParams.get('state')!;
  assert.deepEqual(await gm.completarConsentimiento({ state, code: 'codigo-prueba' }), { usuarioId, resultado: 'conectado' });
  const canje = registro.canjes[0];
  assert.equal(createHash('sha256').update(canje.code_verifier).digest('base64url'), u.searchParams.get('code_challenge'));
  // El state sirve una sola vez
  assert.equal((await gm.completarConsentimiento({ state, code: 'codigo-prueba' })).resultado, 'vencido');

  const fila = db.prepare('SELECT * FROM buzones WHERE usuario_id = ?').get(usuarioId) as any;
  assert.equal(fila.correo, CUENTA);
  assert.notEqual(fila.renovacion_cifrada, 'llave-renovacion-prueba');
  assert.equal(gm.descifrar(fila.renovacion_cifrada), 'llave-renovacion-prueba');
  assert.deepEqual({ ...estadoGmail(usuarioId), leyendo: false }, { disponible: true, automaticoDisponible: true, conectado: true, correo: CUENTA, automatico: true, ultimaLectura: null, leyendo: false });

  // 2. "Buscar ahora": Gmail entra a la misma tubería que la carpeta
  const modelo = modeloSimulado({
    tipo: 'citacion_audiencia', pideAlgo: true,
    propuestas: [
      { tipo: 'conciliacion', fecha: '2026-12-17', hora: '09:00', texto_fecha: 'diecisiete (17) de diciembre de 2026', texto_hora: '9:00 a. m.', modalidad: 'sin_informar', enlace: null },
      { tipo: 'pruebas', fecha: '2026-12-22', hora: '10:00', texto_fecha: '22 de diciembre de 2026', texto_hora: '10:00', modalidad: 'virtual', enlace: null }, // inventada
    ],
  });
  const r = await buscarAhora(usuarioId, modelo);
  assert.equal(r.gmail?.estado, 'ok');
  assert.equal(r.gmail?.leidos, 5);
  assert.equal(r.leidos, 4); // g-5 va a otra persona
  assert.deepEqual(r.bloqueados.map((b) => b.idMensaje), ['g-3']);
  assert.equal(r.leidosConIa, 1);
  assert.match(registro.busquedas[0], /^newer_than:30d \(from:cendoj\.ramajudicial\.gov\.co OR/);
  assert.equal(registro.adjuntos, 0);

  // Al modelo solo fue el correo que las reglas no reconocieron, tapado
  assert.equal(modelo.pedidos.length, 1);
  assert.match(modelo.pedidos[0].contenido, /audiencia de conciliación/);
  assert.doesNotMatch(modelo.pedidos[0].contenido, /Pedro|Pérez/);
  assert.equal(modelo.pedidos[0].esfuerzo, 'low');

  // Propuesta válida, no la inventada; y no entra sola a la agenda
  const propuestas = db.prepare('SELECT * FROM propuestas_audiencia WHERE usuario_id = ?').all(usuarioId) as any[];
  assert.equal(propuestas.length, 1);
  assert.deepEqual(
    { origen: propuestas[0].origen, origen_id: propuestas[0].origen_id, fecha_hora: propuestas[0].fecha_hora, tipo: propuestas[0].tipo, fuente_url: propuestas[0].fuente_url, estado: propuestas[0].estado, radicado: propuestas[0].radicado },
    { origen: 'correo', origen_id: 'g-2', fecha_hora: '2026-12-17T09:00:00-05:00', tipo: 'conciliacion', fuente_url: 'https://mail.google.com/mail/u/0/#all/g-2', estado: 'propuesta', radicado: RADICADO },
  );
  assert.equal((db.prepare("SELECT COUNT(*) n FROM audiencias WHERE usuario_id = ? AND id_externo = 'g-2'").get(usuarioId) as any).n, 0);
  assert.deepEqual(db.prepare("SELECT origen, origen_id, resultado FROM lecturas_ia WHERE usuario_id = ?").all(usuarioId), [{ origen: 'correo', origen_id: 'g-2', resultado: 'ok' }]);

  // Lo de las reglas: la citación va a la agenda y el reenvío propio deja el acceso al expediente
  assert.equal((db.prepare("SELECT fecha_hora FROM audiencias WHERE usuario_id = ? AND id_externo = 'g-1'").get(usuarioId) as any).fecha_hora, '2026-12-17T09:00:00-05:00');
  const acceso = db.prepare("SELECT sistema, enlace, clave_recibida FROM accesos WHERE usuario_id = ? AND id_mensaje = 'g-4'").get(usuarioId) as any;
  assert.deepEqual(acceso, { sistema: 'onedrive', enlace: 'https://etbcsj.sharepoint.com/:f:/g/personal/exp123', clave_recibida: 1 });
  assert.equal(db.prepare("SELECT 1 FROM accesos WHERE id_mensaje = 'g-3'").get(), undefined);
  assert.ok(estadoGmail(usuarioId).ultimaLectura);

  // La novedad leída con IA va rotulada; la citación trae borradores al remitente oficial
  const { novedades } = bandeja(usuarioId);
  const deIa = novedades.find((n) => n.titulo.includes('Leído con IA'));
  assert.equal(deIa?.titulo, 'Citación a audiencia (pide una respuesta) · Leído con IA: verifica en la fuente');
  const cita = novedades.find((n) => n.titulo === 'Citación a audiencia') as any;
  assert.equal(cita.respuestaCorreo.enGmail, 'https://mail.google.com/mail/u/0/#all/g-1');
  assert.deepEqual(cita.respuestaCorreo.borradores.map((b: any) => b.accion), ['confirmar_recibo', 'confirmar_asistencia', 'enviar_datos_contacto']);
  assert.ok(cita.respuestaCorreo.borradores.every((b: any) => b.para === DESPACHO && b.gmail.includes(`authuser=${encodeURIComponent(CUENTA)}`)));
  assert.deepEqual(borradoresDeMensaje(usuarioId, 'g-1')?.borradores.length, 3);
  assert.equal(borradoresDeMensaje(usuarioId, 'g-inexistente'), null);

  // 3. Cada correo se lee con IA una sola vez
  await buscarAhora(usuarioId, modelo);
  assert.equal(modelo.pedidos.length, 1);

  // 4. Corrida sin el token en memoria: lo renueva con la llave guardada
  gm.olvidarToken(usuarioId);
  const corrida = await procesarBuzon(usuarioId, { modelo });
  assert.equal(corrida.gmail?.estado, 'ok');
  assert.equal(registro.renovaciones, 1);

  // Ni el cuerpo ni la clave del correo quedan en la base
  for (const f of [process.env.DB_PATH!, `${process.env.DB_PATH}-wal`]) {
    if (existsSync(f)) assert.doesNotMatch(readFileSync(f).toString('latin1'), new RegExp(`${SECRETO}|Zq81xx|llave-renovacion-prueba|acceso-1|Pedro`));
  }

  // 5. Desconectar revoca la llave y borra el buzón
  await gm.desconectarGmail(usuarioId);
  assert.deepEqual(registro.revocados, ['llave-renovacion-prueba']);
  assert.equal(estadoGmail(usuarioId).conectado, false);
  assert.equal(db.prepare('SELECT 1 FROM buzones WHERE usuario_id = ?').get(usuarioId), undefined);
  // Sin buzón, la corrida sigue con la carpeta y no lee Gmail
  assert.equal((await procesarBuzon(usuarioId, { modelo })).gmail, null);
});

test('si Google retira el permiso, la corrida avisa, borra la llave y no se rompe', async () => {
  const otro = nuevoId();
  db.prepare('INSERT INTO usuarios (id, correo, creado) VALUES (?,?,?)').run(otro, 'otro@ejemplo.co', ahora());
  const state = new URL(gm.urlConsentimiento(otro, true).url).searchParams.get('state')!;
  assert.equal((await gm.completarConsentimiento({ state, code: 'c' })).resultado, 'conectado');
  gm.olvidarToken(otro);
  retirarPermiso = true;
  const r = await procesarBuzon(otro, { modelo: null });
  assert.equal(r.gmail?.estado, 'sin_permiso');
  assert.match(r.gmail?.aviso ?? '', /conecte de nuevo/);
  assert.equal((db.prepare('SELECT renovacion_cifrada FROM buzones WHERE usuario_id = ?').get(otro) as any).renovacion_cifrada, null);
  // Cancelar en Google
  const s2 = new URL(gm.urlConsentimiento(otro, false).url).searchParams.get('state')!;
  assert.deepEqual(await gm.completarConsentimiento({ state: s2, error: 'access_denied' }), { usuarioId: otro, resultado: 'cancelado' });
});
