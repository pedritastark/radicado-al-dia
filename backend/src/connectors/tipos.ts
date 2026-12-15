import type { Fuente, Proceso } from '../domain/tipos.js';
import type { EnlaceProvidencia } from '../domain/enlace-providencia.js';
import type { Publicacion } from '../domain/publicaciones.js';

// Actuación normalizada: igual para CPNU, SAMAI y la API mock.
export interface Actuacion {
  idExterno: string;   // idRegActuacion en CPNU, sequence en SAMAI
  orden: number;
  fecha: string;       // YYYY-MM-DD
  tipo: string;
  anotacion: string | null; // solo en memoria, para clasificar: nunca se guarda
  urlFuente: string | null;
  tieneDocumentos: boolean;
  documentos?: string[]; // enlaces oficiales a los PDF, si la fuente los da
  terminoRegistrado?: { inicio: string | null; fin: string | null } | null;
  /** Consecutivo de registro (consActuacion en la CPNU, sequence en SAMAI): el orden real, no la fecha. */
  consecutivo?: number | null;
  /** Dónde corre ese consecutivo: el idProceso en la CPNU, la corporación en SAMAI. */
  instancia?: string | null;
  enlace?: EnlaceProvidencia; // estado que la notificó y PDF de la providencia, si la fuente ya los da
}

export interface DatosProceso {
  despacho?: string | null;
  codigoDespacho?: string | null;
  clase?: string | null;
  reservado?: boolean;
  ultimaActuacion?: string | null;
  urlFuente?: string | null;
  urlExpediente?: string | null;
}

export type ResultadoConsulta =
  // publicaciones: las leídas del despacho en esta corrida, para unir las decisiones de la CPNU sin volver a pedirlas.
  // omitida: no se le pidió el detalle a la fuente (no hacía falta); lo ya guardado sigue vigente y no se recalcula.
  | { radicado: string; estado: 'ok'; proceso: DatosProceso; actuaciones: Actuacion[]; detalle?: string; publicaciones?: Publicacion[]; omitida?: boolean }
  | { radicado: string; estado: 'no_encontrado'; detalle?: string }
  | { radicado: string; estado: 'error'; detalle: string };

// Toda fuente de novedades implementa esto. Cambiar Croma por la API directa es cambiar el conector.
export interface ConectorNovedades {
  fuente: Fuente;
  nombre: string;
  aplica(p: Proceso): boolean;
  consultar(procesos: Proceso[]): Promise<ResultadoConsulta[]>;
}

export class NoEncontrado extends Error {}

export const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
