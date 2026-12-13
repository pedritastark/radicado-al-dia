import type { Novedad } from "./data";

/**
 * Grupos de novedades según su naturaleza procesal, no según el rótulo de cada fuente:
 * - Las providencias son autos y sentencias (art. 278 CGP): van juntas.
 * - El estado es la forma de notificar los autos (art. 295 CGP), no una decisión: va con las notificaciones.
 * - Los memoriales son escritos de las partes; lo de secretaría es trámite interno del despacho.
 * - "Expediente compartido" no es un acto procesal: es un aviso de acceso que llega al correo.
 * Es solo una forma de ordenar: no interpreta qué debe hacer el abogado ni calcula términos.
 */
export type GrupoNovedad = "decisiones" | "notificaciones" | "audiencias" | "memoriales" | "tramite" | "accesos";

export const GRUPOS_NOVEDAD: Record<GrupoNovedad, { nombre: string; incluye: string }> = {
  decisiones: { nombre: "Decisiones del despacho", incluye: "Autos y sentencias" },
  notificaciones: { nombre: "Notificaciones y comunicaciones", incluye: "Estados, notificaciones, citaciones y oficios" },
  audiencias: { nombre: "Audiencias", incluye: "Citaciones y fijación de fecha" },
  memoriales: { nombre: "Memoriales", incluye: "Escritos radicados por las partes" },
  tramite: { nombre: "Trámite de secretaría", incluye: "Al despacho, reparto, constancias y envíos" },
  accesos: { nombre: "Acceso al expediente", incluye: "Enlaces que llegan a tu correo" },
};

export const ORDEN_GRUPOS: GrupoNovedad[] = ["decisiones", "notificaciones", "audiencias", "memoriales", "tramite", "accesos"];

export function grupoDe(n: Novedad): GrupoNovedad {
  const t = n.titulo.toLowerCase();
  if (n.tipo === "Expediente compartido") return "accesos";
  if (/audiencia/.test(t) && !/^auto\b/.test(t)) return "audiencias";
  // El nombre de la actuación manda sobre el rótulo: "Auto ordena correr traslado" puede llegar como "Estado".
  if (/^(auto|sentencia|fallo)\b/.test(t) || n.tipo === "Auto" || n.tipo === "Providencia") return "decisiones";
  if (n.tipo === "Memorial" || /memorial/.test(t)) return "memoriales";
  if (n.tipo === "Estado" || n.tipo === "Citación" || n.tipo === "Oficio" || /notificaci|estado|citaci|oficio|comunicaci/.test(t)) return "notificaciones";
  return "tramite";
}
