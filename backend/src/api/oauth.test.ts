import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';

// Recorrido completo del ingreso contra un proveedor FALSO (fastify en un puerto libre) y una base SQLite temporal.
const carpeta = mkdtempSync(join(tmpdir(), 'oauth-prueba-'));
process.env.DB_PATH = join(carpeta, 'app.db');
process.env.DEMO_JURADO = '0';

const { db } = await import('../db/index.js');
const { rutasOauth } = await import('./oauth.js');
const { definirProveedores, MS_PERSONALES } = await import('../connectors/oauth.js');

const FRONT = 'http://front.prueba';
const ORG = '11111111-2222-3333-4444-555555555555';

// ---------- Proveedor falso ----------
// Lo que "contesta la persona" en la pantalla del proveedor para el próximo ingreso.
let identidad: { sub: string; email?: string; email_verified?: boolean | string; name?: string; tid?: string; preferred_username?: string };
const codigos = new Map<string, { reto: string; nonce: string; redirect: string; clientId: string; identidad: typeof identidad }>();
const tokensEmitidos: string[] = [];
const jwt = (c: object) => `e30.${Buffer.from(JSON.stringify(c)).toString('base64url')}.sin-firma`;

let falso: FastifyInstance;
let base = '';
let app: FastifyInstance;
const entradas: string[] = [];

before(async () => {
  falso = Fastify();
  falso.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, cuerpo, listo) =>
    listo(null, Object.fromEntries(new URLSearchParams(String(cuerpo)))));
  const token = async (req: { body: Record<string, string> }, rep: { code: (n: number) => { send: (x: object) => unknown } }) => {
    const b = req.body;
    const c = codigos.get(b.code);
    codigos.delete(b.code);
    const secretoOk = (b.client_id === 'cli-g' && b.client_secret === 'sec-g') || (b.client_id === 'cli-m' && b.client_secret === 'sec-m');
    if (!c || !secretoOk || b.grant_type !== 'authorization_code' || b.redirect_uri !== c.redirect || b.client_id !== c.clientId
      || createHash('sha256').update(b.code_verifier ?? '').digest('base64url') !== c.reto) {
      return rep.code(400).send({ error: 'invalid_grant' });
    }
    const accessToken = `at-${randomBytes(8).toString('hex')}`;
    tokensEmitidos.push(accessToken);
    const id = c.identidad;
    const claims = c.clientId === 'cli-g'
      ? { iss: 'https://accounts.google.com', aud: 'cli-g', sub: id.sub, nonce: c.nonce, exp: Math.floor(Date.now() / 1000) + 3600 }
      : { iss: `https://login.microsoftonline.com/${id.tid}/v2.0`, aud: 'cli-m', nonce: c.nonce, ...id };
    return { access_token: accessToken, id_token: jwt(claims), token_type: 'Bearer' };
  };
  falso.post<{ Body: Record<string, string> }>('/g/token', token);
  falso.post<{ Body: Record<string, string> }>('/common/oauth2/v2.0/token', token);
  falso.get('/userinfo', async (req, rep) => {
    if (!tokensEmitidos.includes(String(req.headers.authorization).replace('Bearer ', ''))) return rep.code(401).send({});
    return identidad;
  });
  base = await falso.listen({ port: 0, host: '127.0.0.1' });

  const proveedores = definirProveedores(
    { google: { clientId: 'cli-g', secreto: 'sec-g' }, microsoft: { clientId: 'cli-m', secreto: 'sec-m', tenant: 'common' } },
    { googleAutorizar: `${base}/g/auth`, googleToken: `${base}/g/token`, googleUsuario: `${base}/userinfo`, microsoft: base },
  );
  app = Fastify({ logger: false });
  await app.register(rutasOauth, { proveedores, urlBase: FRONT, alEntrar: (id: string) => { entradas.push(id); } });
  await app.ready();
});

after(async () => {
  await app?.close();
  await falso?.close();
  db.close();
  rmSync(carpeta, { recursive: true, force: true });
});

/** Empieza el ingreso, "acepta" en el proveedor falso y devuelve la query con la que vuelve al callback. */
async function empezar(proveedor: string, volver?: string) {
  const r = await app.inject({ method: 'GET', url: `/api/oauth/${proveedor}/iniciar${volver === undefined ? '' : `?volver=${encodeURIComponent(volver)}`}` });
  assert.equal(r.statusCode, 302);
  const u = new URL(String(r.headers.location));
  assert.equal(u.origin, base);
  const q = u.searchParams;
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.equal(q.get('redirect_uri'), `${FRONT}/api/oauth/${proveedor}/callback`);
  const code = randomBytes(12).toString('hex');
  codigos.set(code, { reto: q.get('code_challenge')!, nonce: q.get('nonce')!, redirect: q.get('redirect_uri')!, clientId: q.get('client_id')!, identidad });
  return { state: q.get('state')!, code };
}
const volverAl = (proveedor: string, q: Record<string, string>) =>
  app.inject({ method: 'GET', url: `/api/oauth/${proveedor}/callback?${new URLSearchParams(q)}` });
const sesionDe = (location: string) => /#sesion=([0-9a-f]+)/.exec(location)?.[1];
const usuario = (correo: string) => db.prepare('SELECT * FROM usuarios WHERE correo = ?').get(correo) as any;

test('Google: crea la sesión con el correo verificado y redirige con el token en el fragmento', async () => {
  identidad = { sub: 'g-1', email: 'Ana.Abogada@Gmail.com', email_verified: true, name: 'Ana Abogada' };
  const { state, code } = await empezar('google');
  const r = await volverAl('google', { state, code });
  assert.equal(r.statusCode, 302);
  const loc = String(r.headers.location);
  assert.match(loc, new RegExp(`^${FRONT}/#sesion=[0-9a-f]{48}$`));
  assert.equal(r.headers['cache-control'], 'no-store');

  const u = usuario('ana.abogada@gmail.com');
  assert.ok(u, 'creó la cuenta');
  assert.equal(u.nombre, 'Ana Abogada');
  const s = db.prepare('SELECT usuario_id FROM sesiones WHERE token = ?').get(sesionDe(loc)) as any;
  assert.equal(s.usuario_id, u.id);
  assert.deepEqual(entradas.at(-1), u.id, 'pasa por la misma lógica del ingreso por correo (modo jurado)');

  const bit = db.prepare("SELECT detalle FROM bitacora WHERE usuario_id = ? AND accion = 'ingreso_oauth'").all(u.id) as any[];
  assert.equal(bit.length, 1);
  assert.deepEqual(JSON.parse(bit[0].detalle), { proveedor: 'google' });
  // Ningún token del proveedor quedó guardado en la base.
  const volcado = JSON.stringify(db.prepare('SELECT * FROM bitacora').all()) + JSON.stringify(db.prepare('SELECT * FROM usuarios').all());
  for (const t of tokensEmitidos) assert.ok(!volcado.includes(t), 'token del proveedor en la base');
});

test('el state es de un solo uso', async () => {
  identidad = { sub: 'g-2', email: 'otro@gmail.com', email_verified: true };
  const { state, code } = await empezar('google');
  assert.ok(sesionDe(String((await volverAl('google', { state, code })).headers.location)));
  const r = await volverAl('google', { state, code });
  assert.equal(r.headers.location, `${FRONT}/?error=vencido`);
  const r2 = await volverAl('google', { state: 'inventado', code: 'x' });
  assert.equal(r2.headers.location, `${FRONT}/?error=vencido`);
});

test('un correo no verificado se rechaza y no crea cuenta', async () => {
  identidad = { sub: 'g-3', email: 'sin.verificar@gmail.com', email_verified: false };
  const { state, code } = await empezar('google');
  const r = await volverAl('google', { state, code });
  assert.equal(r.headers.location, `${FRONT}/?error=correo_no_verificado`);
  assert.equal(usuario('sin.verificar@gmail.com'), undefined);
});

test('un código que no sirve (o un verificador que no cuadra) se rechaza sin detalles', async () => {
  identidad = { sub: 'g-4', email: 'x@gmail.com', email_verified: true };
  const { state } = await empezar('google');
  const r = await volverAl('google', { state, code: 'codigo-falso' });
  assert.equal(r.headers.location, `${FRONT}/?error=proveedor`);
});

test('la persona cancela en el proveedor', async () => {
  const { state } = await empezar('google');
  const r = await volverAl('google', { state, error: 'access_denied', error_description: 'detalle interno' });
  assert.equal(r.headers.location, `${FRONT}/?error=cancelado`);
});

test('volver: la ruta relativa se respeta; una URL absoluta se ignora', async () => {
  identidad = { sub: 'g-5', email: 'volver@gmail.com', email_verified: true };
  let { state, code } = await empezar('google', '/bandeja');
  let loc = String((await volverAl('google', { state, code })).headers.location);
  assert.match(loc, new RegExp(`^${FRONT}/#sesion=[0-9a-f]{48}&volver=%2Fbandeja$`));

  for (const malo of ['https://malo.example/bandeja', '//malo.example/x']) {
    ({ state, code } = await empezar('google', malo));
    loc = String((await volverAl('google', { state, code })).headers.location);
    assert.ok(loc.startsWith(`${FRONT}/#sesion=`) && !loc.includes('volver') && !loc.includes('malo'), loc);
  }
});

test('Microsoft: cuenta personal y de organización (sin dominio confirmado se usa preferred_username)', async () => {
  identidad = { sub: 'm-1', tid: MS_PERSONALES, email: 'ana@outlook.com', preferred_username: 'ana@outlook.com', name: 'Ana' };
  let { state, code } = await empezar('microsoft');
  assert.ok(sesionDe(String((await volverAl('microsoft', { state, code })).headers.location)));
  assert.ok(usuario('ana@outlook.com'));

  identidad = { sub: 'm-2', tid: ORG, email: 'victima@gmail.com', preferred_username: 'pedro@firma.co' };
  ({ state, code } = await empezar('microsoft'));
  assert.ok(sesionDe(String((await volverAl('microsoft', { state, code })).headers.location)));
  assert.ok(usuario('pedro@firma.co'));
  assert.equal(usuario('victima@gmail.com'), undefined);

  identidad = { sub: 'm-3', tid: ORG, email: 'victima@gmail.com' };
  ({ state, code } = await empezar('microsoft'));
  assert.equal((await volverAl('microsoft', { state, code })).headers.location, `${FRONT}/?error=correo_no_verificado`);
});

test('el state de un proveedor no sirve en el otro, y un proveedor no configurado da 404', async () => {
  identidad = { sub: 'g-6', email: 'cruce@gmail.com', email_verified: true };
  const { state, code } = await empezar('google');
  assert.equal((await volverAl('microsoft', { state, code })).headers.location, `${FRONT}/?error=vencido`);

  const solo = Fastify();
  await solo.register(rutasOauth, { proveedores: new Map(), urlBase: FRONT, alEntrar: () => {} });
  for (const url of ['/api/oauth/google/iniciar', '/api/oauth/google/callback', '/api/oauth/__proto__/iniciar', '/api/oauth/apple/iniciar']) {
    assert.equal((await solo.inject({ method: 'GET', url })).statusCode, 404, url);
  }
  await solo.close();
});
