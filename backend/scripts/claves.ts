// Revisa backend/.env y dice qué funciones quedan encendidas, qué falta y qué URIs registrar en Google y Microsoft.
// Nunca imprime el valor de una clave.
//   npm run claves            → revisión local, sin red
//   npm run claves -- --probar → además prueba en vivo, sin gastar: lista modelos de Anthropic (no genera texto)
//                                y abre una conexión SMTP sin enviar correo.
import Anthropic from '@anthropic-ai/sdk';
import nodemailer from 'nodemailer';
import { config } from '../src/config.js';
import { capacidades } from '../src/servicios/capacidades.js';
import { proveedorIa } from '../src/connectors/claude.js';

const probar = process.argv.includes('--probar');
const ok = (s: string) => console.log(`  ✔ ${s}`);
const no = (s: string) => console.log(`  ✘ ${s}`);
const nota = (s: string) => console.log(`    ${s}`);
const falta = (vars: [string, string][]) => vars.filter(([, v]) => !v.trim()).map(([n]) => n);

const c = capacidades();
const base = config.oauth.urlBase;
console.log(`\nLitiGO · claves en backend/.env (OAUTH_URL_BASE = ${base})\n`);

console.log('IA (lectura de autos, asistente del caso, lectura de correos)');
if (c.ia) ok(proveedorIa() === 'openai' ? `OPENAI_API_KEY configurada (modelo ${config.ia.openaiModelo})` : 'ANTHROPIC_API_KEY configurada (Claude)');
else no('Falta la clave de IA: ANTHROPIC_API_KEY (https://platform.claude.com) u OPENAI_API_KEY (https://platform.openai.com)');

console.log('\nIngreso con Google y Gmail de solo lectura');
const g = falta([['GOOGLE_CLIENT_ID', config.oauth.google.clientId], ['GOOGLE_CLIENT_SECRET', config.oauth.google.secreto]]);
if (!g.length) ok('Cliente de Google configurado');
else no(`Falta ${g.join(' y ')}`);
nota('URIs de redirección autorizadas en Google Cloud (Credenciales → tu cliente web):');
nota(`  ${base}/api/oauth/google/callback`);
nota(`  ${base}/api/oauth/gmail/callback`);
nota('Habilita la "Gmail API" y agrega el alcance gmail.readonly en la pantalla de consentimiento (modo Prueba + usuarios de prueba).');
const llave = config.oauth.llaveTokens;
if (!llave) nota('Sin TOKENS_LLAVE: Gmail funciona con "Buscar ahora", sin revisión automática (openssl rand -base64 32).');
else if (Buffer.from(llave, 'base64').length !== 32) no('TOKENS_LLAVE no son 32 bytes en base64: genera una con openssl rand -base64 32');
else ok('TOKENS_LLAVE válida: Gmail puede revisarse automáticamente');

console.log('\nIngreso con Microsoft');
const m = falta([['MICROSOFT_CLIENT_ID', config.oauth.microsoft.clientId], ['MICROSOFT_CLIENT_SECRET', config.oauth.microsoft.secreto]]);
if (!m.length) ok(`Registro de Microsoft configurado (tenant: ${config.oauth.microsoft.tenant})`);
else no(`Falta ${m.join(' y ')}`);
nota(`URI de redirección (plataforma Web en Microsoft Entra): ${base}/api/oauth/microsoft/callback`);

console.log('\nResumen diario por correo');
const s = falta([['SMTP_URL', config.correoDiario.smtpUrl], ['CORREO_REMITENTE', config.correoDiario.remitente]]);
if (!s.length) {
  let valida = true;
  try { const u = new URL(config.correoDiario.smtpUrl); if (!/^smtps?:$/.test(u.protocol)) throw new Error(); } catch { valida = false; }
  if (valida) ok('SMTP configurado (sale a las 9:15 a. m., días hábiles, solo a quien lo active)');
  else no('SMTP_URL no tiene la forma smtps://usuario:clave@servidor:465 (la clave va codificada para URL)');
} else no(`Falta ${s.join(' y ')}`);
if (config.jurado.activo) nota('Modo jurado activo (DEMO_JURADO=1): el resumen por correo no se envía.');

if (!/^https?:\/\/[^/]+$/.test(base)) {
  console.log('');
  no('OAUTH_URL_BASE debe ser la dirección pública del front, sin "/" al final (p. ej. http://localhost:3000)');
}

if (probar) {
  console.log('\nPrueba en vivo (no genera texto ni envía correos)');
  if (c.ia && config.ia.openaiKey && !(config.ia.apiKey && config.ia.proveedor !== 'openai')) {
    try {
      // La lista de la cuenta, no /models/{id}: ese responde 200 con modelos que luego no se pueden usar.
      const r = await fetch('https://api.openai.com/v1/models', { headers: { authorization: `Bearer ${config.ia.openaiKey}` } });
      const ids: string[] = r.ok ? ((await r.json()) as any).data.map((m: { id: string }) => m.id) : [];
      if (r.status === 401) no('OpenAI rechazó la clave (401)');
      else if (!r.ok) no(`OpenAI respondió ${r.status}`);
      else if (ids.includes(config.ia.openaiModelo)) ok(`OpenAI aceptó la clave y la cuenta tiene el modelo ${config.ia.openaiModelo}`);
      else no(`La cuenta de OpenAI no tiene el modelo ${config.ia.openaiModelo}: cambia OPENAI_MODEL (p. ej. ${ids.filter((i) => /^gpt-5\.\d+-mini$/.test(i)).at(-1) ?? 'uno de su lista'})`);
    } catch { no('Sin conexión con OpenAI'); }
  } else if (c.ia) {
    try { await new Anthropic({ apiKey: config.ia.apiKey }).models.retrieve('claude-opus-5-5'); ok('Anthropic aceptó la clave'); }
    catch (e) {
      if (e instanceof Anthropic.AuthenticationError) no('Anthropic rechazó la clave (401)');
      else if (e instanceof Anthropic.APIError) no(`Anthropic respondió ${e.status}`);
      else no('Sin conexión con Anthropic');
    }
  }
  if (c.correoDiario) {
    try { await nodemailer.createTransport(config.correoDiario.smtpUrl).verify(); ok('El servidor SMTP aceptó la conexión y el usuario'); }
    catch { no('El servidor SMTP rechazó la conexión o el usuario'); }
  }
  if (c.google || c.microsoft) nota('Google y Microsoft se prueban entrando: abre el front y pulsa "Continuar con Google / Microsoft".');
}

const encendidas = Object.entries(c).filter(([, v]) => v).map(([k]) => k);
console.log(`\nEncendidas: ${encendidas.length ? encendidas.join(', ') : 'ninguna'} · Reinicia el backend después de cambiar .env.\n`);
