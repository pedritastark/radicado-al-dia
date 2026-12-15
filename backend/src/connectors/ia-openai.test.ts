import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Solo OpenAI configurado: la app debe elegirlo sola. Sin red: fetch simulado.
process.env.ANTHROPIC_API_KEY = '';
process.env.OPENAI_API_KEY = 'sk-prueba';
process.env.OPENAI_MODEL = 'gpt-5.4-mini';
const { proveedorIa, iaDisponible, modeloIa, IaNoDisponible } = await import('./claude.js');

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

const pedido = {
  instrucciones: 'Responde en JSON.',
  contenido: 'Auto del 11 de diciembre.',
  esquema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
  esfuerzo: 'medium' as const,
  historial: [{ rol: 'user' as const, texto: 'antes' }, { rol: 'assistant' as const, texto: 'respuesta' }],
};

function simular(estado: number, cuerpo: unknown) {
  const llamadas: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    llamadas.push({ url, init });
    return new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return llamadas;
}
const respuesta = (content: string | null, extra: Record<string, unknown> = {}) => ({ choices: [{ finish_reason: 'stop', message: { content, ...extra } }] });

test('con solo OPENAI_API_KEY, la IA está disponible y usa OpenAI', () => {
  assert.equal(proveedorIa(), 'openai');
  assert.equal(iaDisponible(), true);
});

test('pide salida estructurada estricta, con el sistema primero y el historial en orden', async () => {
  const llamadas = simular(200, respuesta('{"ok":true}'));
  assert.deepEqual(await modeloIa.json(pedido), { ok: true });
  const { url, init } = llamadas[0];
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  assert.equal((init.headers as Record<string, string>).authorization, 'Bearer sk-prueba');
  const cuerpo = JSON.parse(String(init.body));
  assert.equal(cuerpo.model, 'gpt-5.4-mini');
  assert.equal(cuerpo.reasoning_effort, 'medium');
  assert.deepEqual(cuerpo.response_format.json_schema, { name: 'respuesta', strict: true, schema: pedido.esquema });
  assert.deepEqual(cuerpo.messages.map((m: { role: string }) => m.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(cuerpo.messages.at(-1).content, pedido.contenido);
});

test('los fallos de OpenAI llegan como IaNoDisponible, nunca como respuesta', async () => {
  const casos: [number, unknown, RegExp][] = [
    [401, { error: { code: 'invalid_api_key' } }, /clave de OpenAI no es válida/],
    [429, { error: { code: 'insufficient_quota' } }, /saldo de OpenAI/],
    [500, { error: { code: 'server_error' } }, /respondió 500/],
    [200, respuesta(null, { refusal: 'No puedo ayudar con eso' }), /declinó/],
    [200, { choices: [{ finish_reason: 'length', message: { content: '{"ok":' } }] }, /cortada/],
    [200, respuesta('esto no es JSON'), /JSON válido/],
  ];
  for (const [estado, cuerpo, mensaje] of casos) {
    simular(estado, cuerpo);
    await assert.rejects(modeloIa.json(pedido), (e: Error) => e instanceof IaNoDisponible && mensaje.test(e.message));
  }
});
