import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';

// Cliente único del modelo de IA. Todo lo de IA pasa por aquí: lectura de autos, asistente del caso y
// clasificación de correos. Siempre con salida estructurada (JSON con esquema): nada de texto libre que haya que
// interpretar. Lo que devuelve el modelo se valida después en el dominio, nunca se cree tal cual.
// Dos proveedores con la misma interfaz: Claude (ANTHROPIC_API_KEY) u OpenAI (OPENAI_API_KEY); ver `proveedorIa`.
// Sin ninguna clave, `iaDisponible()` es falso y las funciones de IA no se ofrecen.

export const MODELO = 'claude-opus-5-5';
export type Esfuerzo = 'low' | 'medium' | 'high';

/** No hay clave, el modelo no respondió o respondió algo que no se puede usar. La API responde 503. */
export class IaNoDisponible extends Error {
  constructor(motivo: string, public causa?: unknown) { super(motivo); this.name = 'IaNoDisponible'; }
}
export const MENSAJE_IA_NO_DISPONIBLE = 'La IA no respondió. Intenta de nuevo en un momento.';

export interface PedidoJson {
  instrucciones: string;     // system: fijo, para que se aproveche la caché
  contenido: string;         // el material del usuario (texto ya tapado)
  esquema: Record<string, unknown>; // JSON schema de la salida (additionalProperties: false)
  esfuerzo?: Esfuerzo;
  maxTokens?: number;
  historial?: { rol: 'user' | 'assistant'; texto: string }[];
}

/** Lo que el resto del código necesita del modelo. Las pruebas usan uno simulado con esta misma forma. */
export interface ModeloJson {
  json<T>(pedido: PedidoJson): Promise<T>;
}

/** Con las dos claves manda IA_PROVEEDOR; con una sola, la que haya. */
export function proveedorIa(): 'anthropic' | 'openai' | null {
  const { apiKey, openaiKey, proveedor } = config.ia;
  if (apiKey && openaiKey) return proveedor === 'openai' ? 'openai' : 'anthropic';
  return apiKey ? 'anthropic' : openaiKey ? 'openai' : null;
}
export const iaDisponible = () => proveedorIa() !== null;

let cliente: Anthropic | null = null;
const anthropic = () => (cliente ??= new Anthropic({ apiKey: config.ia.apiKey, timeout: config.ia.timeoutMs, maxRetries: 2 }));

export const modeloClaude: ModeloJson = {
  async json<T>(p: PedidoJson): Promise<T> {
    if (!iaDisponible()) throw new IaNoDisponible('Falta ANTHROPIC_API_KEY');
    let r;
    try {
      r = await anthropic().beta.messages.create({
        model: MODELO,
        max_tokens: p.maxTokens ?? 16_000,
        // Si el modelo declina por sus filtros de seguridad, la API repite la solicitud en el modelo de respaldo.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: p.esfuerzo ?? 'low', format: { type: 'json_schema', schema: p.esquema } },
        system: [{ type: 'text', text: p.instrucciones, cache_control: { type: 'ephemeral' } }],
        messages: [
          ...(p.historial ?? []).map((m) => ({ role: m.rol, content: m.texto })),
          { role: 'user', content: p.contenido },
        ],
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new IaNoDisponible('La clave de Anthropic no es válida', e);
      if (e instanceof Anthropic.RateLimitError) throw new IaNoDisponible('Límite de uso de la IA', e);
      if (e instanceof Anthropic.APIError) throw new IaNoDisponible(`El modelo respondió ${e.status ?? 'sin estado'}`, e);
      throw new IaNoDisponible('No hubo conexión con el modelo', e);
    }
    if (r.stop_reason === 'refusal') throw new IaNoDisponible('El modelo declinó la solicitud');
    if (r.stop_reason === 'max_tokens') throw new IaNoDisponible('La respuesta del modelo quedó cortada');
    const texto = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    try { return JSON.parse(texto) as T; }
    catch (e) { throw new IaNoDisponible('El modelo no devolvió JSON válido', e); }
  },
};

// OpenAI por HTTP (Chat Completions con salida estructurada estricta), sin librería: la interfaz es la misma.
const URL_OPENAI = 'https://api.openai.com/v1/chat/completions';
const esRazonador = (m: string) => /^(gpt-5|o\d)/.test(m); // aceptan reasoning_effort

export const modeloOpenAI: ModeloJson = {
  async json<T>(p: PedidoJson): Promise<T> {
    const { openaiKey, openaiModelo, timeoutMs } = config.ia;
    if (!openaiKey) throw new IaNoDisponible('Falta OPENAI_API_KEY');
    const cuerpo: Record<string, unknown> = {
      model: openaiModelo,
      max_completion_tokens: p.maxTokens ?? 16_000,
      response_format: { type: 'json_schema', json_schema: { name: 'respuesta', strict: true, schema: p.esquema } },
      messages: [
        { role: 'system', content: p.instrucciones },
        ...(p.historial ?? []).map((m) => ({ role: m.rol, content: m.texto })),
        { role: 'user', content: p.contenido },
      ],
    };
    if (esRazonador(openaiModelo)) cuerpo.reasoning_effort = p.esfuerzo ?? 'low';
    let r: Response;
    try {
      r = await fetch(URL_OPENAI, {
        method: 'POST', signal: AbortSignal.timeout(timeoutMs),
        headers: { authorization: `Bearer ${openaiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
    } catch (e) { throw new IaNoDisponible('No hubo conexión con el modelo', e); }
    if (r.status === 401) throw new IaNoDisponible('La clave de OpenAI no es válida');
    if (r.status === 429) throw new IaNoDisponible('Límite de uso o saldo de OpenAI');
    // El cuerpo del error no se registra completo: puede repetir parte del pedido.
    if (!r.ok) throw new IaNoDisponible(`El modelo respondió ${r.status}`, (await r.json().catch(() => null))?.error?.code);
    const d = await r.json().catch(() => null) as any;
    const eleccion = d?.choices?.[0];
    if (eleccion?.message?.refusal) throw new IaNoDisponible('El modelo declinó la solicitud');
    if (eleccion?.finish_reason === 'length') throw new IaNoDisponible('La respuesta del modelo quedó cortada');
    try { return JSON.parse(eleccion?.message?.content ?? '') as T; }
    catch (e) { throw new IaNoDisponible('El modelo no devolvió JSON válido', e); }
  },
};

/** El modelo que usa la app según la clave configurada. Si no hay ninguna, falla con IaNoDisponible. */
export const modeloIa: ModeloJson = {
  json: <T>(p: PedidoJson) => (proveedorIa() === 'openai' ? modeloOpenAI : modeloClaude).json<T>(p),
};

/** Modelo simulado para pruebas: devuelve lo que se le dé (o lo que calcule la función) sin red. */
export const modeloSimulado = (respuesta: unknown | ((p: PedidoJson) => unknown)): ModeloJson & { pedidos: PedidoJson[] } => {
  const pedidos: PedidoJson[] = [];
  return {
    pedidos,
    async json<T>(p: PedidoJson) { pedidos.push(p); return (typeof respuesta === 'function' ? (respuesta as (p: PedidoJson) => unknown)(p) : respuesta) as T; },
  };
};
