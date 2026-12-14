import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  definirProveedores, ErrorOauth, leerIdentidad, MS_PERSONALES, Pendientes, retoPkce, urlAutorizacion, volverPermitido,
} from './oauth.js';

const conf = {
  google: { clientId: 'cli-g', secreto: 'sec-g' },
  microsoft: { clientId: 'cli-m', secreto: 'sec-m', tenant: 'common' },
};
const jwt = (c: object) => `e30.${Buffer.from(JSON.stringify(c)).toString('base64url')}.firma`;

test('PKCE S256: el reto es el sha256 en base64url del verificador (vector del RFC 7636)', () => {
  assert.equal(retoPkce('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const v = 'abc';
  assert.equal(retoPkce(v), createHash('sha256').update(v).digest('base64url'));
});

test('state: un solo uso', () => {
  const p = new Pendientes();
  const s = p.guardar({ proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  assert.ok(s.length >= 32);
  assert.deepEqual(p.tomar(s, 'google'), { proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  assert.equal(p.tomar(s, 'google'), null);
});

test('state: vencido a los 10 minutos, de otro proveedor o inventado', () => {
  let t = 0;
  const p = new Pendientes(10 * 60_000, 100, () => t);
  const s = p.guardar({ proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  t = 10 * 60_000;
  assert.equal(p.tomar(s, 'google'), null);

  const s2 = p.guardar({ proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  assert.equal(p.tomar(s2, 'microsoft'), null);
  assert.equal(p.tomar(s2, 'google'), null, 'un intento con otro proveedor también lo gasta');
  assert.equal(p.tomar('inventado', 'google'), null);
});

test('state: los vencidos se limpian y hay tope de memoria', () => {
  let t = 0;
  const p = new Pendientes(1_000, 3, () => t);
  for (let i = 0; i < 5; i++) p.guardar({ proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  assert.equal(p.tamano, 3);
  t = 2_000;
  p.guardar({ proveedor: 'google', verificador: 'v', nonce: 'n', volver: null });
  assert.equal(p.tamano, 1);
});

test('volver: solo rutas relativas que empiezan por "/"', () => {
  assert.equal(volverPermitido('/bandeja'), '/bandeja');
  assert.equal(volverPermitido('/bandeja?vista=agenda'), '/bandeja?vista=agenda');
  for (const malo of [
    'https://malo.example/bandeja', '//malo.example', '/\\malo.example', 'bandeja', 'javascript:alert(1)',
    '/ruta con espacio', '/a\nb', '/@malo', `/${'a'.repeat(300)}`, undefined, ['/bandeja'], '',
  ]) assert.equal(volverPermitido(malo), null, String(malo));
});

test('URL de autorización: PKCE S256, state, nonce, scopes y callback', () => {
  const ps = definirProveedores(conf);
  const g = new URL(urlAutorizacion(ps.get('google')!, { state: 'st', verificador: 'ver', nonce: 'no', redirectUri: 'http://front/api/oauth/google/callback' }));
  assert.equal(g.origin + g.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(g.searchParams.get('code_challenge'), retoPkce('ver'));
  assert.equal(g.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(g.searchParams.get('scope'), 'openid email profile');
  assert.equal(g.searchParams.get('state'), 'st');
  assert.equal(g.searchParams.get('nonce'), 'no');
  assert.equal(g.searchParams.get('response_type'), 'code');
  assert.equal(g.searchParams.get('redirect_uri'), 'http://front/api/oauth/google/callback');
  assert.equal(g.searchParams.get('code_verifier'), null, 'el verificador nunca sale');
  const m = new URL(urlAutorizacion(ps.get('microsoft')!, { state: 'st', verificador: 'ver', nonce: 'no', redirectUri: 'x' }));
  assert.equal(m.origin + m.pathname, 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
});

test('proveedores: sin cliente o con tenant raro no existen', () => {
  assert.equal(definirProveedores({ ...conf, google: { clientId: 'x', secreto: '' } }).has('google'), false);
  assert.equal(definirProveedores({ ...conf, microsoft: { ...conf.microsoft, tenant: 'evil.com/x?' } }).has('microsoft'), false);
  assert.equal(definirProveedores(conf).size, 2);
});

test('Microsoft: qué correo se acepta', async () => {
  const ms = definirProveedores(conf).get('microsoft')!;
  const org = '11111111-2222-3333-4444-555555555555';
  const base = (tid: string, extra: object) => ({
    accessToken: 'at', idToken: jwt({ aud: 'cli-m', nonce: 'n', tid, iss: `https://login.microsoftonline.com/${tid}/v2.0`, name: 'Ana', ...extra }),
  });
  // Cuenta personal: el correo de la cuenta.
  assert.equal((await leerIdentidad(ms, base(MS_PERSONALES, { email: 'Ana@Outlook.com' }), 'n')).correo, 'ana@outlook.com');
  // Organización sin dominio confirmado: no vale `email` (lo escribe el administrador), sí el nombre de inicio de sesión.
  assert.equal((await leerIdentidad(ms, base(org, { email: 'victima@gmail.com', preferred_username: 'ana@firma.co' }), 'n')).correo, 'ana@firma.co');
  assert.equal((await leerIdentidad(ms, base(org, { email: 'ana@firma.co', xms_edov: true, preferred_username: 'x@firma.co' }), 'n')).correo, 'ana@firma.co');
  await assert.rejects(leerIdentidad(ms, base(org, { email: 'victima@gmail.com' }), 'n'), (e: ErrorOauth) => e.codigo === 'correo_no_verificado');
  await assert.rejects(leerIdentidad(ms, base(org, { preferred_username: '+573001234567' }), 'n'), (e: ErrorOauth) => e.codigo === 'sin_correo');
  // Invitado (#EXT#) no es un correo.
  await assert.rejects(leerIdentidad(ms, base(org, { preferred_username: 'ana_x.co#EXT#@t.onmicrosoft.com' }), 'n'), (e: ErrorOauth) => e.codigo === 'sin_correo');
  // id_token de otro ingreso, de otra app o con emisor que no cuadra.
  await assert.rejects(leerIdentidad(ms, base(org, { preferred_username: 'ana@firma.co' }), 'otro'), (e: ErrorOauth) => e.codigo === 'proveedor');
  await assert.rejects(leerIdentidad(ms, { accessToken: 'at', idToken: jwt({ aud: 'otra', nonce: 'n', tid: org, iss: `https://login.microsoftonline.com/${org}/v2.0` }) }, 'n'), (e: ErrorOauth) => e.codigo === 'proveedor');
  await assert.rejects(leerIdentidad(ms, { accessToken: 'at', idToken: jwt({ aud: 'cli-m', nonce: 'n', tid: org, iss: 'https://malo/v2.0' }) }, 'n'), (e: ErrorOauth) => e.codigo === 'proveedor');
  // Tenant "organizations" no acepta cuentas personales.
  const soloOrg = definirProveedores({ ...conf, microsoft: { ...conf.microsoft, tenant: 'organizations' } }).get('microsoft')!;
  await assert.rejects(leerIdentidad(soloOrg, base(MS_PERSONALES, { email: 'ana@outlook.com' }), 'n'), (e: ErrorOauth) => e.codigo === 'proveedor');
});
