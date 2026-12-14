import type { CategoriaEvento, EstadoAcceso, EtapaSolicitud, Fuente } from './tipos.js';
import { jurisdiccion, parsear } from './radicado.js';

// Formas que usa el front (contrato: ../web/src/lib/data.ts; diferencias en README.md). Aquí solo hay traducciones, sin base de datos.
export type FuenteB = 'CPNU' | 'SAMAI' | 'Publicaciones Procesales' | 'Correo inscrito' | 'Consejo de Estado (simulado)' | 'Registrada por ti';
export type JurisdiccionB = 'Contencioso administrativo' | 'Civil' | 'Laboral' | 'Familia' | 'Penal' | 'Otra';
export type EstadoAccesoB = 'vigente' | 'por_vencer' | 'vencido' | 'sin_acceso' | 'sin_vencimiento';
export type TipoNovedadB = 'Auto' | 'Estado' | 'Actuación' | 'Providencia' | 'Oficio' | 'Memorial' | 'Expediente compartido' | 'Citación';
export type MedioB = 'cpnu' | 'samai' | 'pub' | 'sgde' | 'od' | 'tyba' | 'j21';
export type EstadoMedioB = 'ok' | 'fallo' | 'pend' | 'tuyo' | 'falta' | 'na';
// En qué va el proceso (domain/hitos.ts), con fechas ISO. "dias" es un conteo informativo, no un término.
export type HitoB = { ultimaDecision?: { nombre: string; fecha: string; enlace?: string }; alDespacho?: { desde: string; dias: number } };

export const FUENTES: Record<Fuente, FuenteB> = {
  cpnu: 'CPNU', samai: 'SAMAI', publicaciones: 'Publicaciones Procesales', correo: 'Correo inscrito', siugj: 'Correo inscrito',
  mock_ce: 'Consejo de Estado (simulado)', manual: 'Registrada por ti',
};
export const ETAPAS: EtapaSolicitud[] = ['radicada', 'recibida', 'incorporada', 'en_revision', 'tramitada'];
export const accesoB = (e: EstadoAcceso): EstadoAccesoB => (e === 'desconocido' ? 'sin_vencimiento' : e);

const plano = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Dónde se pide un acceso nuevo. El mismo criterio que usa borrador.ts.
// SIUGJ queda fuera del alcance: ya está automatizado y el reto no lo incluye. Lo laboral se pide por correo al despacho.
export function canalAccesoB(radicado: string): 'correo' | 'samai' {
  const info = parsear(radicado);
  const j = info && jurisdiccion(info);
  return j === 'contencioso' ? 'samai' : 'correo';
}

// Del nombre del juzgado, que es lo que el abogado reconoce; si aún no se sabe, del código de especialidad del radicado.
export function jurisdiccionB(radicado: string, despacho: string | null): JurisdiccionB {
  const info = parsear(radicado);
  if (info && ['03', '23', '33'].includes(info.corporacion)) return 'Contencioso administrativo';
  const d = plano(despacho ?? '');
  if (/promiscuo/.test(d)) return /familia/.test(d) ? 'Familia' : 'Otra';
  if (/familia/.test(d)) return 'Familia';
  if (/penal|garantias|conocimiento|ejecucion de penas|adolescentes/.test(d)) return 'Penal';
  if (/laboral/.test(d)) return 'Laboral';
  if (/civil|pequenas causas/.test(d)) return 'Civil';
  const porCodigo: Record<string, JurisdiccionB> = { '03': 'Civil', '04': 'Penal', '05': 'Laboral', '07': 'Penal', '09': 'Penal', '10': 'Familia', '18': 'Penal', '87': 'Penal', '88': 'Penal' };
  return porCodigo[info?.especialidad ?? ''] ?? 'Otra';
}

// Familia se trata siempre como reservada, aunque la fuente no la marque: puede haber menores.
export const esReservado = (p: { radicado: string; despacho: string | null; reservado: boolean }) =>
  p.reservado || jurisdiccionB(p.radicado, p.despacho) === 'Familia';
export const TITULO_RESERVA = 'Proceso con reserva';

// Capitales por código DANE de departamento: respaldo cuando el directorio de la Rama no trae la ciudad.
const CAPITALES: Record<string, string> = {
  '05': 'Medellín', '08': 'Barranquilla', '11': 'Bogotá', '13': 'Cartagena', '15': 'Tunja', '17': 'Manizales', '18': 'Florencia', '19': 'Popayán',
  '20': 'Valledupar', '23': 'Montería', '25': 'Bogotá', '27': 'Quibdó', '41': 'Neiva', '44': 'Riohacha', '47': 'Santa Marta', '50': 'Villavicencio',
  '52': 'Pasto', '54': 'Cúcuta', '63': 'Armenia', '66': 'Pereira', '68': 'Bucaramanga', '70': 'Sincelejo', '73': 'Ibagué', '76': 'Cali',
  '81': 'Arauca', '85': 'Yopal', '86': 'Mocoa', '88': 'San Andrés', '91': 'Leticia', '94': 'Inírida', '95': 'San José del Guaviare', '97': 'Mitú', '99': 'Puerto Carreño',
};
export function ciudadB(radicado: string, delDirectorio: string | null): string {
  if (delDirectorio) return delDirectorio.replace(/\s*D\.?\s*C\.?$/i, '').trim();
  const municipio = radicado.slice(2, 5);
  // 000 es un tribunal, con sede en la capital. 25001 no es Bogotá.
  return municipio === '000' || (municipio === '001' && !radicado.startsWith('25')) ? CAPITALES[radicado.slice(0, 2)] ?? '' : '';
}

export function tipoNovedadB(titulo: string, categoria: CategoriaEvento): TipoNovedadB {
  const t = plano(titulo);
  if (/^expediente compartido/.test(t)) return 'Expediente compartido';
  if (/^citacion/.test(t)) return 'Citación';
  if (/^(envio de )?notificacion/.test(t)) return 'Actuación';
  if (/memorial/.test(t) || categoria === 'memorial') return 'Memorial';
  if (/\bestado\b|edicto|traslado/.test(t)) return 'Estado';
  if (/\bauto\b/.test(t)) return 'Auto';
  if (/sentencia|fallo|providencia/.test(t)) return 'Providencia';
  if (/\boficio/.test(t)) return 'Oficio';
  return 'Actuación';
}

// "Auto fija fecha audiencia" (CPNU) y "Auto que fija fecha de audiencia" (Publicaciones) son la misma actuación.
// Solo se unen si las palabras coinciden todas: ante la duda quedan separadas, para no esconder una novedad.
const VACIAS = new Set(['que', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'a', 'en', 'por', 'para', 'se', 'al']);
export const claveActuacion = (titulo: string) =>
  [...new Set(plano(titulo).split(/[^a-z0-9]+/).filter((p) => p && !VACIAS.has(p)))].sort().join(' ');

// El correo que notifica una actuación y el registro de esa actuación en la fuente oficial.
// "fallo" y "sentencia" son lo mismo; si cada uno nombra un acto distinto, no son la misma.
const acto = (t: string) => (/\bauto\b/.test(t) ? 'auto' : /\b(sentencia|fallo)\b/.test(t) ? 'sentencia' : null);
export function mismaNotificacion(correo: string, oficial: string): boolean {
  const [c, o] = [plano(correo), plano(oficial)];
  if (!/^notificacion/.test(c)) return false;
  if (/^(envio de )?notificacion/.test(o)) return !acto(c) || !acto(o) || acto(c) === acto(o);
  if (/\bprovidencia\b/.test(c)) return acto(o) !== null;
  const otro = c.match(/\b(estado|traslado)\b/)?.[0];
  return otro ? new RegExp(`\\b${otro}\\b`).test(o) : acto(c) !== null && acto(c) === acto(o);
}

const ZONA = '-05:00'; // Colombia no cambia de hora
export const fechaIso = (f: string) => (f.length === 10 ? `${f}T00:00:00${ZONA}` : f);
export const finDelDia = (f: string) => `${f.slice(0, 10)}T23:59:59${ZONA}`;

export function duracion(inicio: string, fin: string): string {
  const s = Math.max(0, Math.round((Date.parse(fin) - Date.parse(inicio)) / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

const HORA_BOGOTA = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Bogota', hour: 'numeric', hourCycle: 'h23' });
export function modoCorrida(modo: string, inicio: string): 'Completa' | 'Reintento' | 'Tarde' | 'Manual' | 'Ingreso' {
  if (modo === 'manual') return 'Manual';
  if (modo === 'ingreso') return 'Ingreso';
  if (modo !== 'programada') return 'Completa';
  const h = Number(HORA_BOGOTA.format(new Date(inicio)));
  return h < 10 ? 'Completa' : h < 13 ? 'Reintento' : 'Tarde';
}

// Próxima hora programada, de lunes a viernes. Las expresiones son "minuto hora * * 1-5".
export function proximaCorrida(expresiones: readonly string[], desde = new Date()): string {
  const local = new Date(desde.getTime() - 5 * 3_600_000); // hora de Bogotá leída con los métodos UTC
  const opciones: number[] = [];
  for (let d = 0; d <= 7; d++) {
    for (const e of expresiones) {
      const [min, hora] = e.split(' ').map(Number);
      const t = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + d, hora, min));
      if (t.getTime() > local.getTime() && t.getUTCDay() >= 1 && t.getUTCDay() <= 5) opciones.push(t.getTime());
    }
  }
  return new Date(Math.min(...opciones)).toISOString().slice(0, 19) + ZONA;
}
