import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';

// Ingreso con Google y Microsoft (OAuth 2.0 / OpenID Connect con PKCE), sin librerías: fetch y node:crypto.
// Del proveedor solo se usa el correo verificado (y el nombre para la cuenta nueva). Sus tokens no se guardan ni se registran.
// Idea tomada de VIGILO (MIT): retorno permitido, state de un solo uso y reglas de correo verificado por proveedor.

export type IdProveedor = 'google' | 'microsoft';
export const PROVEEDORES: readonly IdProveedor[] = ['google', 'microsoft'];

// Códigos cortos que viajan al login en ?error=. Nunca llevan detalles del proveedor.
export type CodigoError = 'cancelado' | 'vencido' | 'proveedor' | 'correo_no_verificado' | 'sin_correo';
export class ErrorOauth extends Error {
  constructor(readonly codigo: CodigoError) { super(`Ingreso rechazado: ${codigo}`); }
}

// Direcciones de cada proveedor. Las pruebas las cambian por un servidor falso local.
export const BASES = {
  googleAutorizar: 'https://accounts.google.com/o/oauth2/v2/auth',
  googleToken: 'https://oauth2.googleapis.com/token',
  googleUsuario: 'https://openidconnect.googleapis.com/v1/userinfo',
  microsoft: 'https://login.microsoftonline.com',
};
export type Bases = typeof BASES;

export interface Proveedor {
  id: IdProveedor;
  clientId: string;
  secreto: string;
  urlAutorizar: string;
  urlToken: string;
  /** Solo Google: el correo y su verificación salen del userinfo. Microsoft los trae en el id_token. */
  urlUsuario: string | null;
  /** Solo Microsoft: el tenant configurado (common, organizations, consumers o un GUID). */
  tenant: string | null;
  alcance: string;
}

type ConfOauth = Pick<typeof config.oauth, 'google' | 'microsoft'>;

// Tenant de las cuentas personales de Microsoft (outlook.com, hotmail.com, live.com…).
export const MS_PERSONALES = '9188040d-6c67-4c5b-b112-36a304b66dad';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tenantValido = (t: string) => ['common', 'organizations', 'consumers'].includes(t) || GUID.test(t);

/** Los proveedores con cliente configurado. Sin client id y secreto, el proveedor no existe (la ruta responde 404). */
export function definirProveedores(conf: ConfOauth = config.oauth, bases: Bases = BASES): Map<IdProveedor, Proveedor> {
  const m = new Map<IdProveedor, Proveedor>();
  const alcance = 'openid email profile';
  if (conf.google.clientId && conf.google.secreto) {
    m.set('google', {
      id: 'google', clientId: conf.google.clientId, secreto: conf.google.secreto, alcance, tenant: null,
      urlAutorizar: bases.googleAutorizar, urlToken: bases.googleToken, urlUsuario: bases.googleUsuario,
    });
  }
  const t = conf.microsoft.tenant.toLowerCase();
  if (conf.microsoft.clientId && conf.microsoft.secreto && tenantValido(t)) {
    m.set('microsoft', {
      id: 'microsoft', clientId: conf.microsoft.clientId, secreto: conf.microsoft.secreto, alcance, tenant: t,
      urlAutorizar: `${bases.microsoft}/${t}/oauth2/v2.0/authorize`, urlToken: `${bases.microsoft}/${t}/oauth2/v2.0/token`, urlUsuario: null,
    });
  }
  return m;
}

// ---------- State y PKCE ----------

export const aleatorio = (bytes = 32) => randomBytes(bytes).toString('base64url');
/** code_challenge S256 del verificador (RFC 7636). */
export const retoPkce = (verificador: string) => createHash('sha256').update(verificador).digest('base64url');

export interface Pendiente { proveedor: IdProveedor; verificador: string; nonce: string; volver: string | null }

/** Ingresos empezados y aún no terminados, en memoria: cada state sirve una sola vez y vence a los 10 minutos. */
export class Pendientes {
  private m = new Map<string, Pendiente & { vence: number }>();
  constructor(private vigenciaMs = 10 * 60_000, private maximo = 5_000, private reloj = () => Date.now()) {}

  guardar(p: Pendiente): string {
    const t = this.reloj();
    for (const [k, v] of this.m) if (v.vence <= t) this.m.delete(k);
    // Tope para que nadie llene la memoria empezando ingresos: se descarta el más viejo.
    while (this.m.size >= this.maximo) this.m.delete(this.m.keys().next().value as string);
    const state = aleatorio(24);
    this.m.set(state, { ...p, vence: t + this.vigenciaMs });
    return state;
  }

  /** Devuelve y borra el ingreso pendiente. null si no existe, ya se usó, venció o es de otro proveedor. */
  tomar(state: string, proveedor: IdProveedor): Pendiente | null {
    const p = this.m.get(state);
    if (!p) return null;
    this.m.delete(state);
    if (p.vence <= this.reloj() || p.proveedor !== proveedor) return null;
    const { vence: _, ...resto } = p;
    return resto;
  }

  get tamano() { return this.m.size; }
}

/** Ruta de la app a la que volver: solo relativa, empezando por "/" (nada de redirecciones abiertas). */
export function volverPermitido(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 200) return null;
  return /^\/(?![/\\])[A-Za-z0-9\-._~/?=&%]*$/.test(v) ? v : null;
}

export function urlAutorizacion(p: Proveedor, d: { state: string; verificador: string; nonce: string; redirectUri: string }) {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: d.redirectUri,
    response_type: 'code',
    scope: p.alcance,
    state: d.state,
    nonce: d.nonce,
    code_challenge: retoPkce(d.verificador),
    code_challenge_method: 'S256',
    // Quien tiene varias cuentas elige: que no entre por error con la que no es la del Registro de Abogados.
    prompt: 'select_account',
  });
  return `${p.urlAutorizar}?${q}`;
}

// ---------- Canje e identidad ----------

export interface Tokens { accessToken: string; idToken: string }
type Fetch = typeof fetch;
const ESPERA_MS = 10_000;

/** Canjea el código por los tokens. Viven solo en memoria durante este pedido. */
export async function canjearCodigo(p: Proveedor, codigo: string, verificador: string, redirectUri: string, f: Fetch = fetch): Promise<Tokens> {
  let r: Response;
  try {
    r = await f(p.urlToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code: codigo, redirect_uri: redirectUri,
        client_id: p.clientId, client_secret: p.secreto, code_verifier: verificador,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch { throw new ErrorOauth('proveedor'); }
  const d = (await r.json().catch(() => null)) as Record<string, unknown> | null;
  if (!r.ok || typeof d?.access_token !== 'string' || typeof d?.id_token !== 'string') throw new ErrorOauth('proveedor');
  return { accessToken: d.access_token, idToken: d.id_token };
}

/** Lee las afirmaciones del id_token. No se comprueba la firma: llegó directo del endpoint de token por TLS
 *  (OpenID Connect Core 3.1.3.7, punto 6), y nunca se acepta un id_token traído por el navegador. */
export function leerIdToken(idToken: string): Record<string, unknown> {
  const partes = idToken.split('.');
  if (partes.length !== 3) throw new ErrorOauth('proveedor');
  try {
    const c = JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8'));
    if (c && typeof c === 'object' && !Array.isArray(c)) return c;
  } catch { /* abajo */ }
  throw new ErrorOauth('proveedor');
}

const afirma = (v: unknown) => v === true || (typeof v === 'string' && v.trim().toLowerCase() === 'true');
const CORREO = /^[^@\s#]+@[^@\s#]+\.[^@\s#]+$/;
const correo = (v: unknown) => (typeof v === 'string' && v.length <= 254 && CORREO.test(v.trim()) ? v.trim().toLowerCase() : null);
const texto = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 120) : '');

export interface Identidad { proveedor: IdProveedor; correo: string; nombre: string }

/** Comprueba que el id_token es para esta app y este ingreso, y del emisor esperado. */
function revisarIdToken(p: Proveedor, c: Record<string, unknown>, nonce: string, ahora: number) {
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(p.clientId) || c.nonce !== nonce) throw new ErrorOauth('proveedor');
  if (typeof c.exp === 'number' && c.exp * 1000 < ahora - 5 * 60_000) throw new ErrorOauth('proveedor');
  if (p.id === 'google' && !['https://accounts.google.com', 'accounts.google.com'].includes(String(c.iss))) throw new ErrorOauth('proveedor');
  if (p.id === 'microsoft') {
    const tid = typeof c.tid === 'string' ? c.tid : '';
    if (!GUID.test(tid) || c.iss !== `https://login.microsoftonline.com/${tid}/v2.0`) throw new ErrorOauth('proveedor');
    const t = p.tenant;
    const permitido = t === 'common' || (t === 'organizations' && tid !== MS_PERSONALES) || (t === 'consumers' && tid === MS_PERSONALES) || t === tid;
    if (!permitido) throw new ErrorOauth('proveedor');
  }
}

/** Identidad de quien ingresó, con correo verificado. Si no lo hay, ErrorOauth('correo_no_verificado' | 'sin_correo'). */
export async function leerIdentidad(p: Proveedor, tokens: Tokens, nonce: string, f: Fetch = fetch, ahora = Date.now()): Promise<Identidad> {
  const claims = leerIdToken(tokens.idToken);
  revisarIdToken(p, claims, nonce, ahora);

  if (p.id === 'google') {
    let u: Record<string, unknown> | null;
    try {
      const r = await f(p.urlUsuario!, { headers: { Authorization: `Bearer ${tokens.accessToken}` }, redirect: 'error', signal: AbortSignal.timeout(ESPERA_MS) });
      u = r.ok ? ((await r.json()) as Record<string, unknown>) : null;
    } catch { u = null; }
    if (!u || u.sub !== claims.sub) throw new ErrorOauth('proveedor');
    const c = correo(u.email);
    if (!c) throw new ErrorOauth('sin_correo');
    if (!afirma(u.email_verified)) throw new ErrorOauth('correo_no_verificado');
    return { proveedor: 'google', correo: c, nombre: texto(u.name) };
  }

  // Microsoft. En un tenant de trabajo o estudio el administrador puede escribir cualquier correo en el perfil
  // (`email`): solo vale si Microsoft confirma el dominio (`xms_edov`). Si no, se usa el nombre de inicio de sesión
  // (`preferred_username`), cuyo dominio debe estar verificado en el tenant. En las cuentas personales ambos son
  // el alias con el que se entra, que Microsoft verifica al crearlo.
  const personal = claims.tid === MS_PERSONALES;
  const c = personal || afirma(claims.xms_edov)
    ? correo(claims.email) ?? correo(claims.preferred_username)
    : correo(claims.preferred_username);
  if (!c) throw new ErrorOauth(correo(claims.email) ? 'correo_no_verificado' : 'sin_correo');
  return { proveedor: 'microsoft', correo: c, nombre: texto(claims.name) };
}
