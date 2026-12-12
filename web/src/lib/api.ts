// Cliente de la API del backend. Rutas y formato: docs/README-backend.md, sección 4.
import type { Audiencia, Cobertura, Corrida, Novedad, Proceso, Solicitud, Usuario } from "./data";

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
  cobertura: Cobertura;
  corridas: Corrida[];
}

/** Para pedir un nuevo acceso. La app no lo envía: lo hace el abogado. */
export type BorradorAcceso =
  | { canal: "correo"; para: string | null; asunto: string; cuerpo: string }
  | { canal: "ventanilla_samai" | "siugj"; instrucciones: string; url: string };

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
export const agregarProceso = (radicado: string) => pedir<Proceso>("POST", "/procesos", { radicado });
export const borradorAcceso = (procesoId: string) => pedir<BorradorAcceso>("POST", `/procesos/${procesoId}/solicitud-acceso`);
export const confirmarSolicitudAcceso = (procesoId: string) =>
  pedir<{ enviada: string }>("POST", `/procesos/${procesoId}/solicitud-acceso`, { enviada: true });
export const ejecutarCorrida = () => pedir<Corrida>("POST", "/corridas", { modo: "Manual" });

/** Trazabilidad: qué abrió el usuario. Si falla, no interrumpe lo que está haciendo. */
export const anotarEnBitacora = (recurso: "novedad" | "proceso" | "solicitud" | "audiencia" | "expediente", id: string) => {
  pedir("POST", "/bitacora", { recurso, id }).catch(() => {});
};
