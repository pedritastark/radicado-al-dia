import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../../config.js';
import { ENDPOINTS, type HerramientaCroma } from './endpoints.js';
import { NoEncontrado, esperar } from '../tipos.js';

// Clave de fixture: el primer parámetro que identifica la consulta.
function claveFixture(params: Record<string, unknown>): string {
  const v = params.registration_number ?? params.court_code ?? params.document_number ?? params.query ?? params.name ?? 'default';
  return String(v).replace(/[^\w.-]/g, '_');
}

const ESPERA_MAXIMA_MS = 120_000;
const ESPERA_SONDEO_MS = 30_000;

class ErrorCroma extends Error {}

// La conexión no se alcanzó a abrir: la consulta no llegó a Croma y se puede repetir sin pagarla dos veces.
const SIN_CONEXION = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
const noLlego = (e: any) => SIN_CONEXION.includes(e?.cause?.code);

const mensajeError = (e: any): string => (e ? [e.code, e.message].filter(Boolean).join(': ') || JSON.stringify(e) : '').slice(0, 300);

// Toda respuesta viene como { data: … }. Sin "data" es una falla, nunca "no encontrado".
function desempacar<T>(herramienta: string, cuerpo: any): T {
  if (cuerpo?.data == null) throw new ErrorCroma(`Croma ${herramienta}: respuesta sin "data"`);
  return cuerpo.data as T;
}

export class CromaCliente {
  async llamar<T = any>(herramienta: HerramientaCroma, params: Record<string, unknown>): Promise<T> {
    if (config.modoDatos === 'fixtures') return this.fixture<T>(herramienta, params);
    return this.http<T>(herramienta, params);
  }

  // Lote de radicados para la CPNU. En fixtures se arma con los archivos individuales.
  async lotePorRadicado(radicados: string[]): Promise<{ radicado: string; data?: any; error?: string }[]> {
    if (config.modoDatos === 'fixtures') {
      return radicados.map((r) => {
        try { return { radicado: r, data: this.fixture('rama_judicial_cases_by_radicado', { registration_number: r }) }; }
        catch { return { radicado: r, data: { found: false } }; }
      });
    }
    // Un radicado puede fallar dentro de un lote que responde bien: se repiten solo los que fallaron.
    const listos = new Map<string, { radicado: string; data?: any; error?: string }>();
    let pendientes = radicados;
    for (let intento = 1; pendientes.length && intento <= config.croma.reintentos; intento++) {
      if (intento > 1) await esperar(config.croma.esperaReintentoMs);
      try {
        for (const x of await this.lote(pendientes)) listos.set(x.radicado, x);
      } catch (e) {
        if (intento === 1) throw e; // sin ninguna respuesta; http() ya reintentó
        break; // se conserva lo que sí respondió
      }
      pendientes = pendientes.filter((r) => listos.get(r)?.error);
    }
    return radicados.map((r) => listos.get(r)!);
  }

  private async lote(radicados: string[]): Promise<{ radicado: string; data?: any; error?: string }[]> {
    const res = await this.http<any>('rama_judicial_cases_by_radicado_batch', {
      // Sin caché: una respuesta guardada podría ocultar una novedad.
      items: radicados.map((r) => ({ registration_number: r, cache: false })),
    });
    const porIndice = new Map<number, any>((res.results ?? []).map((x: any, i: number) => [x.index ?? i, x]));
    return radicados.map((radicado, i) => {
      const x = porIndice.get(i);
      if (x?.status === 'completed' && x.data) return { radicado, data: x.data };
      return { radicado, error: mensajeError(x?.error) || 'Croma no devolvió este radicado' };
    });
  }

  private fixture<T>(herramienta: HerramientaCroma, params: Record<string, unknown>): T {
    const archivo = join(config.carpetaFixtures, 'croma', herramienta, `${claveFixture(params)}.json`);
    if (!existsSync(archivo)) throw new NoEncontrado(`sin fixture ${archivo}`);
    return JSON.parse(readFileSync(archivo, 'utf8')) as T;
  }

  private async http<T>(herramienta: HerramientaCroma, params: Record<string, unknown>): Promise<T> {
    const { baseUrl, apiKey, reintentos, esperaReintentoMs } = config.croma;
    if (!apiKey) throw new Error('Falta CROMA_API_KEY en el archivo .env');
    const url = new URL(ENDPOINTS[herramienta], baseUrl);
    const headers = { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' };

    let ultimoError = '';
    for (let intento = 1; intento <= reintentos; intento++) {
      let espera: number = esperaReintentoMs;
      let r: Response | null = null;
      try { r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(params) }); }
      catch (e) {
        ultimoError = String(e);
        // Si se cortó después de enviarla pudo haberse cobrado: queda como falla y se revisa en la próxima corrida.
        if (!noLlego(e)) break;
      }
      if (r) {
        const cuerpo = (await r.json().catch(() => null)) as any;
        if (r.status === 202) return this.esperarTrabajo<T>(herramienta, cuerpo?.job?.status_url ?? r.headers.get('location'), headers);
        if (r.ok) return desempacar<T>(herramienta, cuerpo);
        ultimoError = `${r.status} ${mensajeError(cuerpo?.error)}`;
        // Croma no cobra las solicitudes fallidas. Solo 429 y 5xx se reintentan: 400, 401, 402 (sin créditos) y 403 fallarían igual.
        if (r.status !== 429 && r.status < 500) break;
        espera = Number(r.headers.get('retry-after')) * 1000 || esperaReintentoMs;
        if (espera > ESPERA_MAXIMA_MS) break;
      }
      if (intento < reintentos) await esperar(espera);
    }
    throw new ErrorCroma(`Croma ${herramienta}: ${ultimoError}`);
  }

  // Las consultas lentas (p. ej. SIRNA) pueden responder 202: se pregunta por el trabajo hasta que termine.
  // Preguntar no cuesta. Si la red falla mientras tanto se vuelve a preguntar; la consulta, que sí cuesta, no se repite.
  private async esperarTrabajo<T>(herramienta: HerramientaCroma, statusUrl: string | null | undefined, headers: Record<string, string>): Promise<T> {
    if (!statusUrl) throw new ErrorCroma(`Croma ${herramienta}: respuesta 202 sin status_url`);
    const url = new URL(statusUrl, config.croma.baseUrl);
    // La llave solo se envía a Croma.
    if (url.origin !== new URL(config.croma.baseUrl).origin) throw new ErrorCroma(`Croma ${herramienta}: status_url inesperado`);
    const limite = Date.now() + ESPERA_MAXIMA_MS;
    while (Date.now() < limite) {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(ESPERA_SONDEO_MS) }).catch(() => null);
      const cuerpo = (await r?.json().catch(() => null)) as any;
      const estado = cuerpo?.job?.status;
      if (estado === 'completed') return desempacar<T>(herramienta, cuerpo);
      const pasajero = !r || r.ok || r.status === 429 || r.status >= 500;
      if (!pasajero || ['failed', 'canceled', 'expired'].includes(estado)) {
        throw new ErrorCroma(`Croma ${herramienta}: ${mensajeError(cuerpo?.error) || estado || r?.status}`);
      }
      await esperar((Number(r?.headers.get('retry-after')) || 2) * 1000);
    }
    throw new ErrorCroma(`Croma ${herramienta}: el trabajo no terminó a tiempo`);
  }
}

export const croma = new CromaCliente();
