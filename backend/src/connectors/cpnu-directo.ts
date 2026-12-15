import { config } from '../config.js';
import { db } from '../db/index.js';
import { hoyBogota, sumarDias } from '../domain/fechas.js';
import type { Proceso } from '../domain/tipos.js';
import type { SenalCpnu } from '../domain/samai-ahorro.js';
import type { Actuacion, ConectorNovedades, ResultadoConsulta } from './tipos.js';
import { esperar } from './tipos.js';

// API pública v2 de la CPNU, sin clave. Es la fuente oficial de la CPNU en esta app.
// Reglas: una consulta a la vez en todo el servidor, 3 s de pausa, 429/5xx → esperar 20 s, máximo 4 intentos.
// Es inestable: a ratos no contesta o responde 404 a un proceso que sí existe. "No existe" es un 200 con la lista vacía.
const { baseUrl, pausaMs, esperaErrorMs, esperaMaximaMs, reintentos, maxPaginas, diasConDocumentos } = config.cpnuDirecta;
const URL_CPNU = 'https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion';

// La CPNU no contesta (caída, saturada o sin red): distinto de un radicado que falla.
class SinServicio extends Error {}

let turno: Promise<unknown> = Promise.resolve();
function get(ruta: string): Promise<any> {
  const r = turno.then(() => pedir(ruta));
  turno = r.catch(() => {});
  return r;
}

async function pedir(ruta: string): Promise<any> {
  let ultimo = '';
  for (let i = 1; i <= reintentos; i++) {
    let espera = 5_000;
    try {
      const r = await fetch(`${baseUrl}/${ruta}`, { signal: AbortSignal.timeout(esperaMaximaMs) });
      if (r.ok) return await r.json();
      ultimo = `HTTP ${r.status}`;
      if (r.status === 429 || r.status >= 500) espera = esperaErrorMs;
      else if (r.status !== 404) throw new Error(`CPNU: ${ultimo}`);
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('CPNU:')) throw e;
      ultimo = e instanceof Error && e.name === 'TimeoutError' ? 'no respondió a tiempo' : 'respuesta no válida o sin conexión';
    } finally { await esperar(pausaMs); }
    if (i < reintentos) await esperar(espera);
  }
  throw new SinServicio(`CPNU: ${ultimo}`);
}

// Un formato inesperado es una falla, nunca "no encontrado" ni "sin novedades".
function lista(cuerpo: any, campo: string): any[] {
  if (!Array.isArray(cuerpo?.[campo])) throw new Error(`CPNU: la respuesta no trae "${campo}"`);
  return cuerpo[campo];
}

const dia = (s: unknown) => (s ? String(s).slice(0, 10) : null);
const limpio = (s: unknown) => (s ? String(s).replace(/\s+/g, ' ').trim() || null : null);

// Vienen de la más reciente a la más antigua, de a 40. Se sigue a la página siguiente
// mientras no aparezca una actuación ya guardada; si el proceso es nuevo, hasta cubrir 15 días.
async function actuacionesDe(idProceso: number, conocidas: { size: number; has(id: string): boolean }): Promise<any[]> {
  const desde = sumarDias(hoyBogota(), -15);
  const todas: any[] = [];
  for (let pagina = 1; ; pagina++) {
    const cuerpo = await get(`Proceso/Actuaciones/${idProceso}?pagina=${pagina}`);
    const filas = lista(cuerpo, 'actuaciones');
    todas.push(...filas);
    const completa = conocidas.size
      ? filas.some((a) => conocidas.has(String(a.idRegActuacion)))
      : filas.some((a) => String(a.fechaActuacion) < desde);
    if (!filas.length || completa || pagina >= (cuerpo.paginacion?.cantidadPaginas ?? 1)) return todas;
    if (pagina >= maxPaginas) throw new Error('CPNU: demasiadas actuaciones sin revisar');
  }
}

async function consultarUno(p: Proceso): Promise<ResultadoConsulta> {
  const registros = lista(await get(`Procesos/Consulta/NumeroRadicacion?numero=${p.radicado}&SoloActivos=false&pagina=1`), 'procesos')
    .sort((a, b) => String(b.fechaUltimaActuacion ?? '').localeCompare(String(a.fechaUltimaActuacion ?? '')));
  if (!registros.length) return { radicado: p.radicado, estado: 'no_encontrado' };

  const principal = registros[0];
  const proceso = {
    despacho: limpio(principal.despacho), urlFuente: URL_CPNU,
    ultimaActuacion: dia(principal.fechaUltimaActuacion), reservado: registros.some((r) => r.esPrivado),
  };
  // Con reserva no se pide nada más.
  if (proceso.reservado) return { radicado: p.radicado, estado: 'ok', proceso, actuaciones: [] };

  // Revisión incremental: si la fecha de la última actuación no cambió, no se piden las páginas de actuaciones.
  // Solo cuando ya conocemos el proceso y esa fecha no es hoy (el mismo día pueden llegar más actuaciones).
  const yaGuardadas = (db.prepare("SELECT COUNT(*) AS n FROM eventos WHERE fuente = 'cpnu' AND radicado = ?").get(p.radicado) as { n: number }).n;
  if (registros.length === 1 && p.clase && yaGuardadas > 0 && proceso.ultimaActuacion && proceso.ultimaActuacion === p.ultimaActuacion && proceso.ultimaActuacion < hoyBogota()) {
    return { radicado: p.radicado, estado: 'ok', proceso, actuaciones: [], detalle: 'sin cambios desde la última revisión' };
  }

  // El detalle (clase y código del despacho) se pide solo la primera vez.
  const detalle = p.clase ? null : await get(`Proceso/Detalle/${principal.idProceso}`);
  const guardadas = db.prepare("SELECT id_externo, MAX(documentos) AS documentos FROM eventos WHERE fuente = 'cpnu' AND radicado = ? GROUP BY id_externo")
    .all(p.radicado) as { id_externo: string; documentos: string | null }[];
  const conocidas = new Map(guardadas.map((f) => [f.id_externo, f.documentos ? JSON.parse(f.documentos) as string[] : undefined]));

  // Un radicado puede estar en dos sistemas (el viejo y el nuevo): se leen todos.
  const crudas: any[] = [];
  // Cada registro lleva su propio consecutivo (consActuacion): se marca de cuál viene cada actuación.
  for (const r of registros) {
    for (const a of await actuacionesDe(r.idProceso, registros.length > 1 ? new Set() : conocidas)) crudas.push({ ...a, _registro: r.idProceso });
  }
  // Los enlaces se piden solo para actuaciones nuevas y recientes, para no cargar el portal.
  const desde = sumarDias(hoyBogota(), -diasConDocumentos);
  const documentos = new Map<number, string[]>();
  for (const a of crudas) {
    if (a.conDocumentos && String(a.fechaActuacion) >= desde && !conocidas.has(String(a.idRegActuacion))) {
      documentos.set(a.idRegActuacion, await documentosDe(a.idRegActuacion));
    }
  }

  const actuaciones: Actuacion[] = crudas.map((a, i) => ({
    idExterno: String(a.idRegActuacion),
    orden: -i,
    fecha: dia(a.fechaActuacion) ?? '',
    tipo: limpio(a.actuacion) ?? '',
    anotacion: a.anotacion ?? null,
    urlFuente: URL_CPNU,
    tieneDocumentos: Boolean(a.conDocumentos),
    documentos: documentos.get(a.idRegActuacion) ?? conocidas.get(String(a.idRegActuacion)),
    terminoRegistrado: a.fechaInicial || a.fechaFinal ? { inicio: dia(a.fechaInicial), fin: dia(a.fechaFinal) } : null,
    consecutivo: Number.isFinite(Number(a.consActuacion)) && a.consActuacion != null ? Number(a.consActuacion) : null,
    instancia: a._registro != null ? String(a._registro) : null,
  }));
  return {
    radicado: p.radicado, estado: 'ok', actuaciones,
    proceso: { ...proceso, ...(detalle && { codigoDespacho: limpio(detalle.codDespachoCompleto), clase: limpio(detalle.claseProceso ?? detalle.tipoProceso) }) },
  };
}

// Enlaces oficiales a los PDF de una actuación. Solo el enlace: el nombre del archivo puede traer nombres de personas.
async function documentosDe(idActuacion: number): Promise<string[]> {
  try {
    const docs = await get(`Proceso/DocumentosActuacion/${idActuacion}`);
    return Array.isArray(docs) ? docs.map((d) => `${baseUrl}/Descarga/Documento/${d.idRegDocumento}`) : [];
  } catch { return []; } // sin enlace directo, la novedad sigue llevando a la consulta oficial
}

export const cpnuDirecto: ConectorNovedades = {
  fuente: 'cpnu',
  nombre: 'CPNU (API pública v2)',
  aplica: (p) => p.jurisdiccion !== 'contencioso',

  async consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]> {
    const salida: ResultadoConsulta[] = [];
    let caidas = 0;
    for (const p of procesos) {
      // Si dos procesos seguidos quedan sin respuesta, la CPNU está caída: no se insiste con los demás.
      if (caidas >= 2) { salida.push({ radicado: p.radicado, estado: 'error', detalle: 'La CPNU no está disponible' }); continue; }
      try { salida.push(await consultarUno(p)); caidas = 0; }
      catch (e) {
        caidas = e instanceof SinServicio ? caidas + 1 : 0;
        salida.push({ radicado: p.radicado, estado: 'error', detalle: e instanceof Error ? e.message : String(e) });
      }
    }
    return salida;
  },
};

// Consulta pública (página /consulta, sin sesión): solo lo básico del proceso, nunca sujetos ni anotaciones.
// Usa la misma fila que las revisiones: una petición a la vez, con pausa.
export interface DatosBasicosCpnu {
  encontrado: boolean;
  reservado: boolean;
  despacho?: string | null;
  departamento?: string | null;
  clase?: string | null;
  fechaRadicacion?: string | null;
  ultimaActuacion?: string | null;
}
export async function datosBasicos(radicado: string): Promise<DatosBasicosCpnu> {
  const registros = lista(await get(`Procesos/Consulta/NumeroRadicacion?numero=${radicado}&SoloActivos=false&pagina=1`), 'procesos')
    .sort((a, b) => String(b.fechaUltimaActuacion ?? '').localeCompare(String(a.fechaUltimaActuacion ?? '')));
  if (!registros.length) return { encontrado: false, reservado: false };
  if (registros.some((r) => r.esPrivado)) return { encontrado: true, reservado: true };
  const p = registros[0];
  const detalle = await get(`Proceso/Detalle/${p.idProceso}`).catch(() => null);
  return {
    encontrado: true, reservado: false,
    despacho: limpio(p.despacho), departamento: limpio(p.departamento),
    clase: limpio(detalle?.claseProceso ?? detalle?.tipoProceso),
    fechaRadicacion: dia(p.fechaProceso), ultimaActuacion: dia(p.fechaUltimaActuacion),
  };
}

// Detector de cambios para SAMAI: una sola petición (la búsqueda por radicado), por la misma fila con pausa.
// La CPNU replica parte de lo contencioso; si no tiene el proceso, se dice 'no_esta' y Croma decide solo.
export async function senalParaSamai(radicado: string): Promise<SenalCpnu> {
  try {
    const registros = lista(await get(`Procesos/Consulta/NumeroRadicacion?numero=${radicado}&SoloActivos=false&pagina=1`), 'procesos');
    if (!registros.length) return { estado: 'no_esta' };
    // Puede haber un registro por instancia: cuenta la actuación más reciente de todos.
    const fechas = registros.map((r) => dia(r.fechaUltimaActuacion)).filter((f): f is string => Boolean(f)).sort();
    return { estado: 'ok', ultima: fechas.at(-1) ?? null, reservado: registros.some((r) => r.esPrivado) };
  } catch {
    return { estado: 'fallo' };
  }
}
