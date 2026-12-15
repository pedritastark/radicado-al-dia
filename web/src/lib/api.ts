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

async function pedir<T>(metodo: "GET" | "POST" | "PATCH" | "DELETE", ruta: string, cuerpo?: object): Promise<T> {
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
/** Enlace de expediente registrado a mano, para un proceso que ya está en la cuenta. Solo enlace y fechas. */
export const registrarAcceso = (a: { radicado: string; enlace: string; vence: string | null; recibido: string | null }) =>
  pedir<{ ok: true; id: string; nuevo: boolean }>("POST", "/accesos", a);
/** Solo los enlaces que registró el propio abogado. */
export const quitarAcceso = (id: string) => pedir("DELETE", `/accesos/${id}`);
/** Lo que el servidor encontró en un correo pegado. El texto no se guarda: se descarta al responder. */
export interface LecturaCorreo {
  radicados: string[];
  enlace: string | null;
  otrosEnlaces: string[];
  vence: string | null;
  recibido: string | null;
  remitente: { correo: string; oficial: boolean } | null;
  claveRecibida: boolean;
  avisos: string[];
}
export const leerCorreoPegado = (texto: string) => pedir<LecturaCorreo>("POST", "/accesos/leer", { texto });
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

/** Asistente del caso (POST /api/procesos/:radicado/preguntar). Solo responde con lo registrado; cada párrafo trae sus citas. */
export interface CitaAsistente {
  id: string;
  tipo: string;
  fecha: string;
  enlace: string | null;
}
export interface RespuestaAsistente {
  parrafos: { texto: string; citas: CitaAsistente[] }[];
  fueraDeAlcance: boolean;
  sinDatos: boolean;
  descartados: number;
  aviso: string;
}
export type TurnoAsistente = { pregunta: string; respuesta: string };
export const preguntarAlAsistente = (radicado: string, pregunta: string, historial: TurnoAsistente[] = []) =>
  pedir<RespuestaAsistente>("POST", `/procesos/${encodeURIComponent(radicado)}/preguntar`, { pregunta, historial });

/** Ingreso con Google o Microsoft: el backend redirige al proveedor y vuelve a "/" con la sesión en el fragmento. */
export const urlIngresoProveedor = (proveedor: "google" | "microsoft") => `${BASE}/api/oauth/${proveedor}/iniciar`;

/** Si la página llegó del ingreso con Google o Microsoft (#sesion=…), guarda la sesión, limpia la URL
 *  y devuelve la ruta a la que entrar. Sin sesión en el fragmento, null. */
export function tomarSesionDelProveedor(): string | null {
  const f = new URLSearchParams(window.location.hash.slice(1));
  const sesion = f.get("sesion");
  if (!sesion) return null;
  // El fragmento sale de la barra de direcciones y del historial antes de cualquier otra cosa.
  history.replaceState(null, "", window.location.pathname + window.location.search);
  if (!/^[A-Za-z0-9]{16,128}$/.test(sesion)) return null;
  sessionStorage.setItem(CLAVE, sesion);
  const volver = f.get("volver") ?? "";
  // Solo rutas de la propia app: nada de redirecciones abiertas.
  return /^\/(?![/\\])[A-Za-z0-9\-._~/?=&%]*$/.test(volver) ? volver : "/bandeja";
}

/** Resumen diario por correo: solo al propio correo del abogado. `disponible` = el servidor tiene SMTP y no es modo jurado. */
export interface Preferencias {
  resumenDiario: boolean;
  disponible: boolean;
}
export const getPreferencias = () => pedir<Preferencias>("GET", "/preferencias");
export const cambiarPreferencias = (cambio: { resumenDiario: boolean }) => pedir<Preferencias>("PATCH", "/preferencias", cambio);
/** Envía uno ahora al propio correo. Máximo uno cada 10 minutos (429 con el mensaje de espera). */
export const probarResumenCorreo = () => pedir<{ ok: true }>("POST", "/preferencias/resumen/prueba");

/** Audiencia que la IA encontró en un auto. Es una propuesta: solo entra a la agenda si el abogado la acepta. */
export interface PropuestaAudiencia {
  id: string;
  procesoId: string;
  /** La novedad (el auto) de donde salió. */
  novedadId: string | null;
  origen: "auto" | "correo";
  tipo: string;
  titulo: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM; null si el auto no la dice o no se pudo comprobar: el abogado la escribe al aceptar. */
  hora: string | null;
  modalidad: "presencial" | "virtual" | "mixta" | "sin_informar";
  enlace: string | null;
  /** La providencia oficial donde verificar la fecha. */
  fuenteUrl: string | null;
  creado: string;
}
export const getPropuestas = () => pedir<{ aviso: string; propuestas: PropuestaAudiencia[] }>("GET", "/propuestas");
export const aceptarPropuesta = (id: string, hora?: string) => pedir<{ ok: true; audienciaId?: string }>("POST", `/propuestas/${id}/aceptar`, hora ? { hora } : {});
export const descartarPropuesta = (id: string) => pedir<{ ok: true }>("POST", `/propuestas/${id}/descartar`, {});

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
