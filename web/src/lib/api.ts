// Cliente de la API del backend. Rutas y formato: docs/README-backend.md, sección 4.
import type { Audiencia, Cobertura, Corrida, EstadoTarea, Novedad, Proceso, Solicitud, Tarea, TipoTarea, Usuario } from "./data";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
const CLAVE = "radicado-sesion";

/** codigo 0: el servidor no respondió. */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly codigo: number
  ) {
    super(mensaje);
  }
}

async function pedir<T>(metodo: "GET" | "POST" | "PATCH", ruta: string, cuerpo?: object): Promise<T> {
  // La sesión dura lo que dure la pestaña.
  const sesion = sessionStorage.getItem(CLAVE);
  let r: Response;
  try {
    r = await fetch(`${BASE}/api${ruta}`, {
      method: metodo,
      headers: { ...(sesion && { Authorization: `Bearer ${sesion}` }), ...(cuerpo && { "Content-Type": "application/json" }) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi("No hay conexión con el servidor.", 0);
  }
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorApi(datos?.error ?? "El servidor no pudo responder.", r.status);
  return datos;
}

export interface DatosBandeja {
  aviso: string;
  usuario: Usuario;
  /** Hay una revisión de fuentes en curso: volver a pedir la bandeja cada 3 segundos. */
  actualizando: boolean;
  ultimaRevision: string | null;
  ultimaSincronizacion: string | null;
  /** Lo que no se pudo leer en la última revisión y no corresponde a un proceso de la lista. */
  avisosRevision: string[];
  proximaCorrida: string;
  procesos: Proceso[];
  novedades: Novedad[];
  solicitudes: Solicitud[];
  audiencias: Audiencia[];
  tareas: Tarea[];
  cobertura: Cobertura;
  corridas: Corrida[];
}

/** Para pedir un nuevo acceso. La app no lo envía: lo hace el abogado. */
export type BorradorAcceso =
  | { canal: "correo"; para: string | null; asunto: string; cuerpo: string }
  | { canal: "ventanilla_samai"; instrucciones: string; url: string };

export async function ingresar(correo: string) {
  const { sesion } = await pedir<{ sesion: string }>("POST", "/auth/correo", { correo });
  sessionStorage.setItem(CLAVE, sesion);
}

export function salir() {
  const fin = pedir("POST", "/auth/salir").catch(() => {});
  sessionStorage.removeItem(CLAVE);
  return fin;
}

export const getBandeja = () => pedir<DatosBandeja>("GET", "/bandeja");
export const marcarNovedad = (id: string, cambio: { leida?: boolean; archivada?: boolean }) => pedir("PATCH", `/novedades/${id}`, cambio);
export const leerTodas = () => pedir("POST", "/novedades/leer-todas");
export const destacarProceso = (id: string, destacado: boolean) => pedir("PATCH", `/procesos/${id}`, { destacado });
/** Con enlace, guarda también el acceso al expediente (solo enlace y vencimiento). */
export const agregarProceso = (radicado: string, acceso?: { enlace: string; vence: string | null }) => pedir<Proceso>("POST", "/procesos", { radicado, ...acceso });
/** Importar desde un archivo: solo viaja la lista de radicados (el archivo se lee en el navegador). */
export type ResultadoLote = { agregados: string[]; yaEstaban: string[]; sinCupo: string[]; invalidos: number; aviso?: string };
export const agregarLote = (radicados: string[]) => pedir<ResultadoLote>("POST", "/procesos/lote", { radicados });
/** Un memorial radicado por fuera (ventanilla, presencial) que ninguna fuente reportó. */
export const agregarSolicitud = (s: { radicado: string; asunto: string; etapa: string; fecha: string }) => pedir("POST", "/solicitudes", s);
export type NuevaTarea = { radicado: string; titulo: string; tipo: TipoTarea; nota?: string; vence: string | null };
export type CambioTarea = { estado?: EstadoTarea; titulo?: string; nota?: string | null; vence?: string | null };
export const crearTarea = (t: NuevaTarea) => pedir<{ ok: true; id: string }>("POST", "/tareas", t);
export const cambiarTarea = (id: string, c: CambioTarea) => pedir("PATCH", `/tareas/${id}`, c);
export type NuevaAudiencia = { radicado: string; tipo: string; fecha: string; hora: string; modalidad: "virtual" | "presencial"; lugar: string };
export const agregarAudiencia = (a: NuevaAudiencia) => pedir<{ ok: true; id: string }>("POST", "/audiencias", a);
export const borradorAcceso = (procesoId: string) => pedir<BorradorAcceso>("POST", `/procesos/${procesoId}/solicitud-acceso`);
export const confirmarSolicitudAcceso = (procesoId: string) =>
  pedir<{ enviada: string }>("POST", `/procesos/${procesoId}/solicitud-acceso`, { enviada: true });
export const ejecutarCorrida = () => pedir<Corrida>("POST", "/corridas", { modo: "Manual" });

/** Trazabilidad: qué abrió el usuario. Si falla, no interrumpe lo que está haciendo. */
export const anotarEnBitacora = (recurso: "novedad" | "proceso" | "solicitud" | "audiencia" | "tarea" | "expediente", id: string) => {
  pedir("POST", "/bitacora", { recurso, id }).catch(() => {});
};

// Avisos del navegador (Web Push): el servidor envía lo urgente aunque la app esté cerrada.
export const clavePush = () => pedir<{ clave: string }>("GET", "/push/clave");
export const suscribirPush = (suscripcion: PushSubscriptionJSON) => pedir<{ ok: boolean; entregas: number }>("POST", "/push/suscripcion", { suscripcion });
export const quitarPush = (endpoint: string) => pedir<{ ok: boolean }>("POST", "/push/quitar", { endpoint });
export const probarPush = () => pedir<{ entregas: number }>("POST", "/push/prueba");

/** Consulta pública por radicado (página /consulta, sin sesión). */
export interface ConsultaPublica {
  radicado: string;
  jurisdiccion: string;
  codigoDespacho: string;
  anio: number;
  instancia: string;
  reservado: boolean;
  cpnu: {
    encontrado: boolean;
    despacho?: string | null;
    departamento?: string | null;
    clase?: string | null;
    fechaRadicacion?: string | null;
    ultimaActuacion?: string | null;
  } | null;
  cpnuError: string | null;
  despacho: { correo: string; ciudad: string | null } | null;
  enlaces: { fuente: string; titulo: string; detalle: string; url: string; copiarRadicado?: boolean }[];
  aviso: string;
}
export const consultaPublica = (radicado: string) => pedir<ConsultaPublica>("GET", `/publico/radicado/${encodeURIComponent(radicado)}`);

/** "Fuentes y despachos" (vista de Revisión): cifras informativas de los procesos del usuario, no una medición oficial. */
export interface VentanaFuente {
  corridas: number;
  consultas: number;
  respondieron: number;
  porcentaje: number | null;
}
export interface Metricas {
  aviso: string;
  fuentes: {
    fuente: string;
    nombre: string;
    ultimos7: VentanaFuente;
    ultimos30: VentanaFuente;
    segundosPorRevision: { mediana: number; promedio: number; muestras: number } | null;
  }[];
  actuacionesPorDia: { fecha: string; total: number }[];
  despachos: { despacho: string; codigo: string | null; pares: number; medianaDias: number; minDias: number; maxDias: number; pocosDatos: boolean }[];
  despachosSinDatos: number;
  muestraMinima: number;
}
export const getMetricas = () => pedir<Metricas>("GET", "/metricas");

/** Funciones opcionales que el servidor tiene configuradas (IA, Google, Microsoft, Gmail, resumen por correo). */
export interface Capacidades {
  ia: boolean;
  google: boolean;
  microsoft: boolean;
  gmail: boolean;
  gmailAutomatico: boolean;
  correoDiario: boolean;
}
const SIN_CAPACIDADES: Capacidades = { ia: false, google: false, microsoft: false, gmail: false, gmailAutomatico: false, correoDiario: false };
let capacidadesEnCurso: Promise<Capacidades> | null = null;
/** Se piden una vez por pestaña; si el servidor no responde, todo queda apagado. */
export function getCapacidades(): Promise<Capacidades> {
  return (capacidadesEnCurso ??= pedir<Capacidades>("GET", "/capacidades").catch(() => {
    capacidadesEnCurso = null;
    return SIN_CAPACIDADES;
  }));
}

/** Gmail de solo lectura. La app no envía nada: solo lee los correos de la Rama Judicial. */
export interface EstadoGmail {
  disponible: boolean;
  automaticoDisponible: boolean;
  conectado: boolean;
  correo: string | null;
  automatico: boolean;
  ultimaLectura: string | null;
  leyendo: boolean;
}
export const getEstadoGmail = () => pedir<EstadoGmail>("GET", "/gmail/estado");
/**
 * Conectar es una navegación a Google y no lleva la sesión: se pide un pase de un solo uso (vence en un minuto)
 * y se navega con él. La sesión nunca va en la URL.
 */
export async function conectarGmail(automatico: boolean) {
  const { pase } = await pedir<{ pase: string }>("POST", "/gmail/pase");
  // Va al backend (o al proxy /api del front), que redirige a Google: no es una página de Next.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = `${BASE}/api/gmail/conectar?pase=${encodeURIComponent(pase)}${automatico ? "&automatico=1" : ""}`;
}
export const buscarEnGmail = () => pedir<{ iniciada: boolean }>("POST", "/gmail/buscar");
export const desconectarGmail = () => pedir<{ ok: boolean; revocado: boolean }>("POST", "/gmail/desconectar");
