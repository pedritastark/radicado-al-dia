/**
 * Colores del flujo de un memorial, uno por etapa, con sentido de avance:
 * Radicada (celeste, enviado) → Recibida (azul) → Incorporada (verde azulado, ya está en el expediente)
 * → En revisión (ámbar, esperando al despacho) → Tramitada (verde, cerrado).
 * Cada etapa siempre va con su nombre o su número, así que el color nunca es la única señal.
 * Es la única fuente de color de las etapas.
 */
export const COLOR_ETAPA = [
  { chip: "bg-sky-100 text-sky-800", activo: "bg-[#0ea5e9] text-white", punto: "bg-[#0ea5e9]", borde: "border-[#0ea5e9]" },
  { chip: "bg-blue-100 text-blue-800", activo: "bg-[#2563eb] text-white", punto: "bg-[#2563eb]", borde: "border-[#2563eb]" },
  { chip: "bg-teal-100 text-teal-800", activo: "bg-[#0d9488] text-white", punto: "bg-[#0d9488]", borde: "border-[#0d9488]" },
  { chip: "bg-amber-100 text-amber-800", activo: "bg-[#d97706] text-white", punto: "bg-[#d97706]", borde: "border-[#d97706]" },
  { chip: "bg-green-100 text-green-800", activo: "bg-[#16a34a] text-white", punto: "bg-[#16a34a]", borde: "border-[#16a34a]" },
] as const;
