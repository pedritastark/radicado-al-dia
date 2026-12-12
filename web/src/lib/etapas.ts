/**
 * Colores del flujo de una solicitud, de gris (radicada) a verde (tramitada).
 * Es la única fuente de color de las etapas: listas, resumen y detalle la usan.
 */
export const COLOR_ETAPA = [
  { chip: "bg-slate-100 text-slate-700", activo: "bg-slate-600 text-white", punto: "bg-slate-400", borde: "border-slate-400" },
  { chip: "bg-sky-100 text-sky-800", activo: "bg-sky-600 text-white", punto: "bg-sky-500", borde: "border-sky-500" },
  { chip: "bg-blue-100 text-blue-800", activo: "bg-blue-600 text-white", punto: "bg-blue-500", borde: "border-blue-500" },
  { chip: "bg-violet-100 text-violet-800", activo: "bg-violet-600 text-white", punto: "bg-violet-500", borde: "border-violet-500" },
  { chip: "bg-emerald-100 text-emerald-800", activo: "bg-emerald-600 text-white", punto: "bg-emerald-500", borde: "border-emerald-500" },
] as const;
