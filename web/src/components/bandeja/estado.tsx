"use client";

import { createContext, useContext } from "react";
import type { DatosBandeja } from "@/lib/api";
import type { EstadoAcceso, Proceso } from "@/lib/data";

export type Carpeta = "resumen" | "novedades" | "expedientes" | "solicitudes" | "agenda" | "procesos" | "cobertura";
export type Seleccion = { tipo: "novedad" | "proceso" | "solicitud" | "audiencia"; id: string } | null;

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
  agregarProceso: (radicado: string) => Promise<void>;
  /** Inicia una revisión de fuentes. Sigue por detrás mientras `actualizando` sea true. */
  ejecutar: () => void;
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
