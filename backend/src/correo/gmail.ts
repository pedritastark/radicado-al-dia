import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { db, ahora, registrar } from '../db/index.js';
import { enlacesDe, sinEtiquetas, type CorreoCrudo } from './leer.js';

// Gmail con permiso de SOLO LECTURA (gmail.readonly). Idea tomada de VIGILO (MIT), clients/gmail.py.
//
// El consentimiento es propio y aparte del ingreso con Google: PKCE y state guardados aquí, en memoria.
// - "Buscar ahora": Google entrega solo un token de acceso, que vive en memoria y vence en una hora.
//   Si el servidor se reinicia, se pierde y la abogada vuelve a conectar.
// - "Revisión automática": se pide además la llave de renovación (access_type=offline). Se guarda cifrada con
//   AES-256-GCM (TOKENS_LLAVE) en la tabla buzones y con ella se saca un token nuevo en cada corrida.
// Del correo no se guarda nada: se convierte en `CorreoCrudo` en memoria y pasa por la misma tubería de la carpeta.
// Los adjuntos no se descargan.

export const ALCANCE = 'https://www.googleapis.com/auth/gmail.readonly';
const ALCANCES = ['openid', 'email', ALCANCE];

// Cambiables en las pruebas, que usan un servidor de Gmail falso.
export const urlsGoogle = {
  autorizar: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revocar: 'https://oauth2.googleapis.com/revoke',
  api: 'https://gmail.googleapis.com/gmail/v1/users/me',
};

const ESPERA_MS = 20_000;
const MARGEN_MS = 60_000; // no usar un token que vence en medio de una lectura
const VIGENCIA_ESTADO_MS = 10 * 60_000;
const VIGENCIA_PASE_MS = 60_000;
export const MAXIMO_CORREOS = 100;
const DIAS = 30;

/** Google no entregó el permiso de lectura (lo desmarcó o canceló). */
export class SinPermiso extends Error { constructor() { super('Google no entregó el permiso de lectura de Gmail'); } }
/** Google ya no acepta la llave de renovación: la abogada quitó el permiso. Hay que volver a conectar. */
export class PermisoRetirado extends Error { constructor() { super('Gmail retiró el permiso'); } }
/** El token ya no sirve (401). */
export class AccesoVencido extends Error { constructor() { super('El acceso a Gmail venció'); } }
/** Google no respondió o respondió con error. Nunca lleva el token ni el cuerpo de la respuesta. */
export class GmailNoDisponible extends Error {}

export const redirectGmail = () => `${config.oauth.urlBase}/api/oauth/gmail/callback`;
export const gmailConfigurado = () => Boolean(config.oauth.google.clientId && config.oauth.google.secreto);

// ---------- Llave de renovación cifrada ----------

function llaveCifrado(base64 = config.oauth.llaveTokens): Buffer | null {
  if (!base64) return null;
  const k = Buffer.from(base64, 'base64');
  return k.length === 32 ? k : null;
}
/** La revisión automática solo se ofrece si hay con qué cifrar la llave (32 bytes en base64). */
export const cifradoDisponible = () => llaveCifrado() !== null;

/** "v1.iv.etiqueta.cifrado" en base64url. AES-256-GCM: si alguien cambia un byte, no se descifra. */
export function cifrar(texto: string, base64?: string): string {
  const k = llaveCifrado(base64);
  if (!k) throw new Error('Falta TOKENS_LLAVE válida (32 bytes en base64)');
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const cifrado = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv, c.getAuthTag(), cifrado].map((x) => (typeof x === 'string' ? x : x.toString('base64url'))).join('.');
}

export function descifrar(guardado: string, base64?: string): string {
  const k = llaveCifrado(base64);
  const [v, iv, etiqueta, cifrado] = guardado.split('.');
  if (!k || v !== 'v1' || !iv || !etiqueta || cifrado === undefined) throw new Error('Llave cifrada ilegible');
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(etiqueta, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(cifrado, 'base64url')), d.final()]).toString('utf8');
}

// ---------- Tokens de acceso, solo en memoria ----------

const tokens = new Map<string, { token: string; correo: string; vence: number }>();
export function guardarToken(usuarioId: string, token: string, correo: string, segundos: number) {
  tokens.set(usuarioId, { token, correo, vence: Date.now() + segundos * 1000 });
}
export function tokenVigente(usuarioId: string) {
  const t = tokens.get(usuarioId);
  if (t && t.vence - MARGEN_MS <= Date.now()) { tokens.delete(usuarioId); return null; }
  return t ?? null;
}
export const olvidarToken = (usuarioId: string) => tokens.delete(usuarioId);

// ---------- Consentimiento: pase, state y PKCE ----------

// GET /api/gmail/conectar es una navegación del navegador: no lleva el encabezado Authorization. En vez de poner la
// sesión en la URL (quedaría en el historial y en los registros), el front pide antes un pase con su sesión:
// aleatorio, de un solo uso y que vence en un minuto. Solo sirve para empezar el consentimiento de esa usuaria.
const pases = new Map<string, { usuarioId: string; vence: number }>();
const estados = new Map<string, { usuarioId: string; verificador: string; automatico: boolean; vence: number }>();
const limpiar = (m: Map<string, { vence: number }>) => { for (const [k, v] of m) if (v.vence < Date.now()) m.delete(k); };

export function crearPase(usuarioId: string): string {
  limpiar(pases);
  const pase = randomBytes(24).toString('base64url');
  pases.set(pase, { usuarioId, vence: Date.now() + VIGENCIA_PASE_MS });
  return pase;
}
export function usarPase(pase: string): string | null {
  const p = pases.get(pase);
  pases.delete(pase);
  return p && p.vence >= Date.now() ? p.usuarioId : null;
}

export const retoPkce = (verificador: string) => createHash('sha256').update(verificador).digest('base64url');

/** A dónde mandar a la abogada para que dé el permiso. `automatico` solo si el servidor puede cifrar la llave. */
export function urlConsentimiento(usuarioId: string, quiereAutomatico: boolean): { url: string; automatico: boolean } {
  limpiar(estados);
  const automatico = quiereAutomatico && cifradoDisponible();
  const state = randomBytes(24).toString('base64url');
  const verificador = randomBytes(32).toString('base64url');
  estados.set(state, { usuarioId, verificador, automatico, vence: Date.now() + VIGENCIA_ESTADO_MS });
  const u = db.prepare('SELECT correo FROM usuarios WHERE id = ?').get(usuarioId) as { correo: string } | undefined;
  const p = new URLSearchParams({
    client_id: config.oauth.google.clientId,
    redirect_uri: redirectGmail(),
    response_type: 'code',
    scope: ALCANCES.join(' '),
    state,
    code_challenge: retoPkce(verificador),
    code_challenge_method: 'S256',
    access_type: automatico ? 'offline' : 'online',
    ...(automatico && { prompt: 'consent' }), // sin esto Google no vuelve a entregar la llave de renovación
    ...(u?.correo && { login_hint: u.correo }),
  });
  return { url: `${urlsGoogle.autorizar}?${p}`, automatico };
}

export type ResultadoConexion = 'conectado' | 'cancelado' | 'sin_permiso' | 'vencido' | 'error';

/** Regreso de Google. El state es de un solo uso y dice de quién es; sin él no se sabe a quién conectar. */
export async function completarConsentimiento(q: { state?: string; code?: string; error?: string }): Promise<{ usuarioId: string | null; resultado: ResultadoConexion }> {
  const tx = q.state ? estados.get(q.state) : undefined;
  if (q.state) estados.delete(q.state);
  if (!tx || tx.vence < Date.now()) return { usuarioId: null, resultado: 'vencido' };
  const { usuarioId } = tx;
  if (q.error) return { usuarioId, resultado: q.error === 'access_denied' ? 'cancelado' : 'error' };
  if (!q.code) return { usuarioId, resultado: 'error' };
  try {
    const c = await canjear(q.code, tx.verificador);
    const correo = await cuentaDe(c.token);
    if (!correo) { await revocar(c.renovacion ?? c.token); return { usuarioId, resultado: 'error' }; }
    const cifrada = tx.automatico && c.renovacion ? cifrar(c.renovacion) : null;
    // Reconectar sin revisión automática descarta la llave anterior: solo queda lo que ella eligió esta vez.
    db.prepare(`INSERT INTO buzones (usuario_id, proveedor, correo, renovacion_cifrada, creado) VALUES (?, 'gmail', ?, ?, ?)
      ON CONFLICT (usuario_id) DO UPDATE SET proveedor = 'gmail', correo = excluded.correo, renovacion_cifrada = excluded.renovacion_cifrada`)
      .run(usuarioId, correo, cifrada, ahora());
    guardarToken(usuarioId, c.token, correo, c.segundos);
    registrar(usuarioId, 'gmail_conectado', { automatico: Boolean(cifrada) });
    return { usuarioId, resultado: 'conectado' };
  } catch (e) {
    if (e instanceof SinPermiso) return { usuarioId, resultado: 'sin_permiso' };
    console.error('Gmail, al conectar:', e instanceof Error ? e.message : 'error');
    return { usuarioId, resultado: 'error' };
  }
}

// ---------- Google: canje, renovación, revocación ----------

async function pedir(url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(ESPERA_MS) });
  } catch (e) {
    throw new GmailNoDisponible(`Gmail no respondió (${(e as Error).name})`);
  }
}
const formulario = (datos: Record<string, string>): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(datos).toString(),
});

export async function canjear(codigo: string, verificador: string) {
  const r = await pedir(urlsGoogle.token, formulario({
    code: codigo, code_verifier: verificador, grant_type: 'authorization_code', redirect_uri: redirectGmail(),
    client_id: config.oauth.google.clientId, client_secret: config.oauth.google.secreto,
  }));
  if (!r.ok) throw new GmailNoDisponible(`HTTP ${r.status} al canjear el permiso`);
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof j.access_token !== 'string' || !String(j.scope ?? '').split(' ').includes(ALCANCE)) throw new SinPermiso();
  return {
    token: j.access_token,
    segundos: Number(j.expires_in ?? 3600),
    renovacion: typeof j.refresh_token === 'string' ? j.refresh_token : null,
  };
}

export async function renovar(llave: string): Promise<{ token: string; segundos: number }> {
  const r = await pedir(urlsGoogle.token, formulario({
    grant_type: 'refresh_token', refresh_token: llave, client_id: config.oauth.google.clientId, client_secret: config.oauth.google.secreto,
  }));
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if ((r.status === 400 || r.status === 401) && j.error === 'invalid_grant') throw new PermisoRetirado();
  if (!r.ok || typeof j.access_token !== 'string') throw new GmailNoDisponible(`HTTP ${r.status} al renovar`);
  if (j.scope !== undefined && !String(j.scope).split(' ').includes(ALCANCE)) throw new PermisoRetirado();
  return { token: j.access_token, segundos: Number(j.expires_in ?? 3600) };
}

/** Anula el permiso en Google. Si no responde, el token de acceso igual vence en menos de una hora. */
export async function revocar(token: string): Promise<boolean> {
  try { return (await pedir(urlsGoogle.revocar, formulario({ token }))).ok; } catch { return false; }
}

// ---------- API de Gmail ----------

async function api<T>(token: string, ruta: string, q: Record<string, string> = {}): Promise<T> {
  const r = await pedir(`${urlsGoogle.api}${ruta}${Object.keys(q).length ? `?${new URLSearchParams(q)}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
  if (r.status === 401) throw new AccesoVencido();
  if (!r.ok) throw new GmailNoDisponible(`Gmail respondió HTTP ${r.status}`);
  return (await r.json()) as T;
}

export async function cuentaDe(token: string): Promise<string> {
  const p = await api<{ emailAddress?: string }>(token, '/profile');
  return String(p.emailAddress ?? '').toLowerCase();
}

/**
 * Búsqueda en el servidor de Gmail: los últimos 30 días, de los dominios oficiales, más lo que la abogada se
 * reenvió desde su propia cuenta y menciona esos dominios (el encabezado "De:" del original).
 */
export function busquedaGmail(dominios: readonly string[] = config.correo.dominiosOficiales, dias = DIAS): string {
  const de = dominios.map((d) => `from:${d}`).join(' OR ');
  return `newer_than:${dias}d (${de} OR (from:me (${dominios.join(' OR ')})))`;
}

export async function buscarIds(token: string, q: string, maximo = MAXIMO_CORREOS): Promise<string[]> {
  const ids: string[] = [];
  let pagina: string | undefined;
  do {
    const r = await api<{ messages?: { id?: string }[]; nextPageToken?: string }>(token, '/messages', {
      q, maxResults: String(Math.min(100, maximo - ids.length)), ...(pagina && { pageToken: pagina }),
    });
    for (const m of r.messages ?? []) if (typeof m.id === 'string' && /^[\w-]+$/.test(m.id)) ids.push(m.id);
    pagina = r.nextPageToken;
  } while (pagina && ids.length < maximo);
  return ids.slice(0, maximo);
}

export const leerMensaje = (token: string, id: string) => api<MensajeGmail>(token, `/messages/${encodeURIComponent(id)}`, { format: 'full' });

// ---------- De mensaje de Gmail a CorreoCrudo (puro) ----------

export interface ParteGmail {
  mimeType?: string;
  filename?: string;
  headers?: { name?: string; value?: string }[];
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: ParteGmail[];
}
export interface MensajeGmail { id: string; internalDate?: string; payload?: ParteGmail }

const direcciones = (v: string) => v.toLowerCase().match(/[\w.+-]+@[\w.-]+\w/g) ?? [];
const decodificar = (datos: string, charset: string) => {
  const bytes = Buffer.from(datos, 'base64url');
  try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch { return bytes.toString('utf8'); }
};
const charsetDe = (p: ParteGmail) =>
  (p.headers ?? []).find((h) => h.name?.toLowerCase() === 'content-type')?.value?.match(/charset="?([\w-]+)/i)?.[1] ?? 'utf-8';

/**
 * Gmail anota al recibir (Authentication-Results) si el correo pasó SPF, DKIM o DMARC y con qué dominio. Sin esto
 * el remitente se puede falsificar (hay campañas de phishing con falsas citaciones). Solo se mira el primero: los
 * de más abajo pudo escribirlos quien envía. Idea tomada de VIGILO (MIT).
 */
export function autenticadoComo(resultados: string, dominios: readonly string[]): boolean {
  const oficial = (d: string) => dominios.some((o) => d === o || d.endsWith('.' + o)) || d === 'ramajudicial.gov.co' || d.endsWith('.ramajudicial.gov.co');
  for (const m of resultados.toLowerCase().matchAll(/\b(spf|dkim|dmarc)=pass\b[^;]*?\b(?:smtp\.mailfrom|header\.i|header\.d|header\.from)=(?:[^\s;@]*@)?([\w.-]+)/g)) {
    if (oficial(m[2].replace(/\.$/, ''))) return true;
  }
  return false;
}

/** El mensaje en memoria, con el texto plano (o el HTML sin etiquetas) y los enlaces. Los adjuntos no se tocan. */
export function aCorreoCrudo(m: MensajeGmail, dominios: readonly string[] = config.correo.dominiosOficiales): CorreoCrudo {
  const carga = m.payload ?? {};
  const cab = carga.headers ?? [];
  const valor = (n: string) => cab.filter((h) => h.name?.toLowerCase() === n).map((h) => h.value ?? '');
  const remitente = direcciones(valor('from')[0] ?? '')[0] ?? '';
  if (!remitente) throw new Error('correo sin remitente');
  const planos: string[] = [];
  const htmls: string[] = [];
  const pendientes = [carga];
  while (pendientes.length) {
    const p = pendientes.shift()!;
    pendientes.push(...(p.parts ?? []));
    if (p.filename || p.body?.attachmentId || !p.body?.data) continue; // adjunto o parte vacía
    const tipo = (p.mimeType ?? '').toLowerCase();
    if (tipo === 'text/plain') planos.push(decodificar(p.body.data, charsetDe(p)));
    else if (tipo === 'text/html') htmls.push(decodificar(p.body.data, charsetDe(p)));
  }
  const html = htmls.join('\n');
  const texto = planos.length ? planos.join('\n') : sinEtiquetas(html);
  const recibido = Number(m.internalDate);
  const fecha = Number.isFinite(recibido) && recibido > 0 ? new Date(recibido) : new Date(valor('date')[0] ?? Date.now());
  const dominio = remitente.split('@')[1] ?? '';
  const diceSerOficial = dominios.some((d) => dominio === d || dominio.endsWith('.' + d));
  return {
    idMensaje: m.id,
    remitente,
    destinatarios: [...new Set([...valor('to'), ...valor('cc'), ...valor('delivered-to')].flatMap(direcciones))],
    asunto: valor('subject')[0] ?? '',
    fecha: (Number.isNaN(fecha.getTime()) ? new Date() : fecha).toISOString(),
    texto,
    enlaces: enlacesDe(html || texto, texto),
    origen: 'gmail',
    ...(diceSerOficial && !autenticadoComo(valor('authentication-results')[0] ?? '', dominios) && { sinAutenticar: true }),
  };
}

// ---------- Buzón conectado ----------

export interface FilaBuzon { usuario_id: string; correo: string; renovacion_cifrada: string | null; ultima_lectura: string | null }
export const buzonDe = (usuarioId: string) =>
  db.prepare("SELECT usuario_id, correo, renovacion_cifrada, ultima_lectura FROM buzones WHERE usuario_id = ? AND proveedor = 'gmail'").get(usuarioId) as FilaBuzon | undefined;

/**
 * El token vigente: el de memoria o uno nuevo con la llave guardada. null si no hay cómo leer.
 * Si Google ya no acepta la llave, se borra y se lanza PermisoRetirado.
 */
export async function accesoGmail(usuarioId: string): Promise<{ token: string; correo: string } | null> {
  const t = tokenVigente(usuarioId);
  if (t) return t;
  const b = buzonDe(usuarioId);
  if (!b?.renovacion_cifrada) return null;
  let llave: string;
  try { llave = descifrar(b.renovacion_cifrada); } catch { llave = ''; }
  try {
    if (!llave) throw new PermisoRetirado(); // cambió TOKENS_LLAVE: hay que volver a conectar
    const r = await renovar(llave);
    guardarToken(usuarioId, r.token, b.correo, r.segundos);
    return { token: r.token, correo: b.correo };
  } catch (e) {
    if (e instanceof PermisoRetirado) {
      db.prepare('UPDATE buzones SET renovacion_cifrada = NULL WHERE usuario_id = ?').run(usuarioId);
      registrar(usuarioId, 'gmail_permiso_retirado');
    }
    throw e;
  }
}

/** Lo que trajo Gmail, en memoria. `cuenta`: la dirección conectada, que también vale como destinatario. */
export interface LecturaGmail { correos: CorreoCrudo[]; ilegibles: number; cuenta: string }

/**
 * Lee los correos de la búsqueda. modo 'corrida': solo si hay revisión automática (llave guardada).
 * null = no hay buzón que leer. Lanza si Gmail falla: quien llama lo anota y sigue con lo demás.
 */
export async function leerGmail(usuarioId: string, modo: 'ahora' | 'corrida'): Promise<LecturaGmail | null> {
  if (!gmailConfigurado()) return null;
  const b = buzonDe(usuarioId);
  if (!b || (modo === 'corrida' && !b.renovacion_cifrada)) return null;
  const acceso = await accesoGmail(usuarioId);
  if (!acceso) return null;
  try {
    const ids = await buscarIds(acceso.token, busquedaGmail());
    const correos: CorreoCrudo[] = [];
    let ilegibles = 0;
    // De a cinco: Gmail limita las consultas por segundo de cada usuario.
    for (let i = 0; i < ids.length; i += 5) {
      const lote = await Promise.allSettled(ids.slice(i, i + 5).map((id) => leerMensaje(acceso.token, id)));
      for (const r of lote) {
        if (r.status === 'rejected' && r.reason instanceof AccesoVencido) throw r.reason;
        try { if (r.status === 'fulfilled') correos.push(aCorreoCrudo(r.value)); else ilegibles++; } catch { ilegibles++; }
      }
    }
    return { correos, ilegibles, cuenta: acceso.correo };
  } catch (e) {
    if (e instanceof AccesoVencido) olvidarToken(usuarioId);
    throw e;
  }
}

export const marcarLectura = (usuarioId: string) => db.prepare('UPDATE buzones SET ultima_lectura = ? WHERE usuario_id = ?').run(ahora(), usuarioId);

/** Revoca en Google (la llave anula todo el permiso) y borra el buzón. */
export async function desconectarGmail(usuarioId: string): Promise<{ revocado: boolean }> {
  const b = buzonDe(usuarioId);
  const t = tokenVigente(usuarioId);
  let llave: string | null = null;
  if (b?.renovacion_cifrada) { try { llave = descifrar(b.renovacion_cifrada); } catch { /* ilegible: queda el token */ } }
  olvidarToken(usuarioId);
  const aRevocar = llave ?? t?.token;
  const revocado = aRevocar ? await revocar(aRevocar) : false;
  db.prepare('DELETE FROM buzones WHERE usuario_id = ?').run(usuarioId);
  registrar(usuarioId, 'gmail_desconectado', { revocado });
  return { revocado };
}

/** El correo en Gmail, para verificar en la fuente. */
export const enlaceGmail = (idMensaje: string) => `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(idMensaje)}`;
