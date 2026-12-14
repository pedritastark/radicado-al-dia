"use client";

import { Star } from "lucide-react";
import { createContext, useContext } from "react";
import type { DatosBandeja } from "@/lib/api";
import type { EstadoAcceso, Proceso, TipoTarea } from "@/lib/data";

export type Carpeta = "resumen" | "novedades" | "solicitudes" | "tareas" | "agenda" | "procesos" | "cobertura";
export type Seleccion = { tipo: "novedad" | "proceso" | "solicitud" | "audiencia" | "tarea"; id: string } | null;

/** Lo que devuelve GET /api/bandeja más las acciones. Cada acción cambia la pantalla de inmediato y se guarda en el servidor. */
export interface BandejaCtx extends Omit<DatosBandeja, "aviso" | "ultimaRevision"> {
  /** Toda novedad, solicitud y audiencia apunta a un proceso de la lista: lo garantiza la API. */
  procesoPorId: (id: string) => Proceso;
  carpeta: Carpeta;
  irA: (c: Carpeta, s?: Seleccion) => void;
  seleccion: Seleccion;
  seleccionar: (s: Seleccion) => void;
  marcar: (novedadId: string, leida: boolean) => void;
  marcarTodas: () => void;
  /** Quita (o devuelve) una novedad que el abogado ya dio por revisada. */
  archivar: (id: string, si: boolean) => void;
  busqueda: string;
  /** El abogado dice que ya pidió el acceso. La app nunca lo envía. */
  confirmarSolicitudAcceso: (procesoId: string) => void;
  /** Falla si el radicado no es válido. */
  agregarProceso: (radicado: string, acceso?: { enlace: string; vence: string | null }) => Promise<void>;
  /** Varios radicados a la vez (importar desde un archivo). Respeta el tope del modo jurado: lo que no cupo vuelve en `sinCupo`. */
  agregarLote: (radicados: string[]) => Promise<import("@/lib/api").ResultadoLote>;
  /** Pone o quita la estrella de un proceso. */
  destacar: (procesoId: string, si: boolean) => void;
  /** Filtro rápido compartido: solo procesos destacados (y sus novedades). */
  soloDestacados: boolean;
  setSoloDestacados: (v: boolean) => void;
  /** Falla si el proceso no está en la lista o los datos no son válidos. */
  agregarSolicitud: (s: { radicado: string; asunto: string; etapa: string; fecha: string }) => Promise<void>;
  agregarAudiencia: (a: import("@/lib/api").NuevaAudiencia) => Promise<string>;
  /** Abre el modal de nueva tarea; con procesoId llega con el radicado ya puesto. */
  /** Abre el modal de nueva tarea. Desde una novedad llega con el proceso y el tipo sugerido. */
  nuevaTarea: (procesoId?: string, sugerido?: { tipo?: TipoTarea; desde?: string }) => void;
  /** Crea una tarea y devuelve su id. */
  crearTarea: (t: import("@/lib/api").NuevaTarea) => Promise<string>;
  /** Cambia estado, texto o fecha. Al cumplirla o descartarla sale de Tareas, pero queda en el historial del proceso. */
  cambiarTarea: (id: string, c: import("@/lib/api").CambioTarea) => void;
  /** Inicia una revisión de fuentes. Sigue por detrás mientras `actualizando` sea true. */
  ejecutar: () => void;
  /** Vuelve a pedir la bandeja (por ejemplo, al aceptar una audiencia propuesta por la IA). */
  recargar: () => Promise<void>;
}

export const Ctx = createContext<BandejaCtx | null>(null);
export const useBandeja = () => useContext(Ctx)!;

const ESTILO: Record<EstadoAcceso, { punto: string; texto: string }> = {
  vencido: { punto: "bg-red-600", texto: "text-red-700" },
  por_vencer: { punto: "bg-amber-500", texto: "text-amber-700" },
  sin_acceso: { punto: "bg-transparent ring-1 ring-inset ring-muted-foreground/60", texto: "text-muted-foreground" },
  vigente: { punto: "bg-emerald-600", texto: "text-emerald-700" },
  sin_vencimiento: { punto: "bg-emerald-600", texto: "text-emerald-700" },
};

export function IndicadorAcceso({ estado, children, className = "" }: { estado: EstadoAcceso; children: React.ReactNode; className?: string }) {
  const e = ESTILO[estado];
  return (
    <span className={`inline-flex items-center gap-1.5 ${e.texto} ${className}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${e.punto}`} />
      {children}
    </span>
  );
}

/** Estrella para destacar un proceso. Detiene el clic para no abrir la fila. */
export function Estrella({ procesoId, className = "" }: { procesoId: string; className?: string }) {
  const { procesoPorId, destacar } = useBandeja();
  const on = !!procesoPorId(procesoId)?.destacado;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        destacar(procesoId, !on);
      }}
      aria-pressed={on}
      aria-label={on ? "Quitar de destacados" : "Destacar proceso"}
      title={on ? "Quitar de destacados" : "Destacar proceso"}
      className={`flex size-8 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        on ? "text-amber-500 hover:bg-amber-50" : "text-muted-foreground/40 hover:bg-muted hover:text-amber-500"
      } ${className}`}
    >
      <Star className="size-[18px]" fill={on ? "currentColor" : "none"} />
    </button>
  );
}

/** Interruptor rápido "solo destacados", compartido por Procesos y Novedades. */
export function FiltroDestacados({ cuantos, compacto = false }: { cuantos: number; compacto?: boolean }) {
  const { soloDestacados, setSoloDestacados } = useBandeja();
  return (
    <button
      type="button"
      onClick={() => setSoloDestacados(!soloDestacados)}
      aria-pressed={soloDestacados}
      title={soloDestacados ? "Ver todos" : "Ver solo los destacados"}
      aria-label={soloDestacados ? "Ver todos" : "Ver solo los destacados"}
      className={`flex shrink-0 items-center gap-1.5 border transition-colors ${compacto ? "h-7 rounded-full px-2.5 text-xs" : "h-10 rounded-lg px-3 text-sm"} outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        soloDestacados ? "border-amber-300 bg-amber-50 text-amber-800" : "bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      }`}
    >
      <Star className={`${compacto ? "size-3.5" : "size-4"} ${soloDestacados ? "text-amber-500" : ""}`} fill={soloDestacados ? "currentColor" : "none"} />
      {compacto && "Destacados"}
      <span className="tabular-nums">{cuantos}</span>
    </button>
  );
}
