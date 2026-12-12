"use client";

import { createContext, useContext } from "react";
import type { Corrida, EstadoAcceso, Proceso } from "@/lib/data";

export type Carpeta = "resumen" | "novedades" | "expedientes" | "solicitudes" | "agenda" | "procesos" | "cobertura";
export type Seleccion = { tipo: "novedad" | "proceso" | "solicitud" | "audiencia"; id: string } | null;

export interface BandejaCtx {
  carpeta: Carpeta;
  irA: (c: Carpeta, s?: Seleccion) => void;
  seleccion: Seleccion;
  seleccionar: (s: Seleccion) => void;
  leidas: Set<string>;
  esNueva: (novedadId: string) => boolean;
  marcar: (novedadId: string, leida: boolean) => void;
  marcarTodas: () => void;
  /** Novedades que el abogado ya dio por revisadas y quitó de la lista. */
  archivadas: Set<string>;
  archivar: (id: string, si: boolean) => void;
  busqueda: string;
  solicitudesAcceso: Record<string, string>;
  enviarSolicitudAcceso: (procesoId: string) => void;
  procesos: Proceso[];
  agregarProceso: (p: Proceso) => void;
  corridas: Corrida[];
  corriendo: boolean;
  pasoCorrida: number;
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
