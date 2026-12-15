// Tipos internos del backend. Las formas que recibe el front están en bandeja.ts.

export type Fuente = 'cpnu' | 'samai' | 'siugj' | 'correo' | 'mock_ce' | 'publicaciones' | 'manual';
export type Jurisdiccion = 'ordinaria' | 'contencioso' | 'laboral_siugj';
// ejemplo: proceso ficticio de la demo (radicado que no existe). Nunca se consulta en las fuentes oficiales.
export type OrigenProceso = 'correo' | 'mock_ce' | 'samai_nombre' | 'manual' | 'ejemplo';

export type CategoriaEvento =
  | 'providencia'
  | 'estado_notificacion'
  | 'memorial'
  | 'audiencia'
  | 'reparto'
  | 'cierre'
  | 'secretaria'
  | 'otro';

export type EstadoAcceso = 'vigente' | 'por_vencer' | 'vencido' | 'desconocido' | 'sin_acceso';
export type SistemaAcceso = 'sgde' | 'onedrive' | 'samai' | 'siugj';
// Etapas del reto. En SAMAI "tramitada" se infiere de una providencia posterior (ver inferida).
export type EtapaSolicitud = 'radicada' | 'recibida' | 'incorporada' | 'en_revision' | 'tramitada';
export type EstadoCobertura = 'ok' | 'fallo' | 'pend' | 'falta' | 'na';

export interface Proceso {
  radicado: string;
  jurisdiccion: Jurisdiccion;
  despacho: string | null;
  codigoDespacho: string | null;
  clase: string | null;
  reservado: boolean;
  origenes: OrigenProceso[];
  confirmado: boolean;
  ultimaActuacion: string | null;
  urlFuente: string | null;
  urlExpediente: string | null;
}

export interface Evento {
  id: string;
  radicado: string;
  fuente: Fuente;
  categoria: CategoriaEvento;
  titulo: string;
  fecha: string;
  urlFuente: string | null;
  destacado: boolean;
  notificadoAUsted: boolean;
  terminoRegistrado: { inicio: string | null; fin: string | null } | null;
  visto: boolean;
}

export interface Acceso {
  id: string;
  radicado: string | null;
  sistema: SistemaAcceso;
  despacho: string | null;
  codigoDespacho: string | null;
  remitenteDominio: string | null;
  remitenteVerificado: boolean;
  enviado: string;
  vence: string | null;
  enlace: string | null;
  claveRecibida: boolean;
  asociacion: 'confirmada' | 'revisar' | 'sin_radicado';
  estado: EstadoAcceso; // se calcula al leer, con la fecha de hoy
  manual: boolean; // lo registró el abogado (no llegó por el buzón): solo esos se pueden quitar
}

export interface Solicitud {
  id: string;
  radicado: string;
  numero: string | null;
  etapa: EtapaSolicitud;
  fechas: Partial<Record<EtapaSolicitud, string>>;
  fuente: Fuente;
  inferida: boolean; // true si "tramitada" se dedujo de una providencia posterior
  idOrigen?: string | null; // id externo de la actuación del memorial (SAMAI); null si no salió de una actuación
}

export interface Audiencia {
  id: string;
  radicado: string;
  fechaHora: string;
  tipo: string | null;
  enlace: string | null;
  /** Sala o dirección escrita por el abogado (audiencias presenciales registradas a mano). */
  lugar?: string | null;
  fuente: Fuente;
}

export interface FilaCobertura {
  radicado: string;
  fuente: Fuente;
  dia: string;
  estado: EstadoCobertura;
  detalle: string | null;
}

// Aviso fijo que acompaña toda respuesta con novedades.
export const AVISO_LEGAL =
  'Información de apoyo. No reemplaza la notificación judicial, no calcula términos ni da consejo jurídico. Verifique siempre en la fuente oficial.';
