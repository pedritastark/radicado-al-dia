/** Etiquetas en forma de pill, con un punto de color. Compartidas por el resumen y las listas. */
export type Tono = "marino" | "rosa" | "naranja" | "ambar" | "indigo" | "violeta" | "cielo" | "teal" | "fucsia" | "lima" | "gris" | "azul" | "verde";
export const TONO: Record<Tono, string> = {
  marino: "bg-primary text-primary-foreground [--punto:var(--color-white)]",
  rosa: "bg-rose-100 text-rose-800 [--punto:var(--color-rose-500)]",
  naranja: "bg-orange-100 text-orange-800 [--punto:var(--color-orange-500)]",
  ambar: "bg-amber-100 text-amber-800 [--punto:var(--color-amber-500)]",
  indigo: "bg-indigo-100 text-indigo-800 [--punto:var(--color-indigo-500)]",
  violeta: "bg-violet-100 text-violet-800 [--punto:var(--color-violet-500)]",
  cielo: "bg-sky-100 text-sky-800 [--punto:var(--color-sky-500)]",
  teal: "bg-teal-100 text-teal-800 [--punto:var(--color-teal-500)]",
  fucsia: "bg-fuchsia-100 text-fuchsia-800 [--punto:var(--color-fuchsia-500)]",
  lima: "bg-lime-100 text-lime-800 [--punto:var(--color-lime-600)]",
  gris: "bg-slate-100 text-slate-700 [--punto:var(--color-slate-400)]",
  azul: "bg-blue-100 text-blue-800 [--punto:var(--color-blue-500)]",
  verde: "bg-emerald-100 text-emerald-800 [--punto:var(--color-emerald-500)]",
};
/**
 * Colores de las novedades por lo que significan, no uno por tipo:
 * - Azul: decisiones del despacho (providencia, la más fuerte; auto).
 * - Ámbar: publicaciones que notifican (estado).
 * - Violeta: audiencias (citación), igual que en la agenda.
 * - Verde: llegó un acceso nuevo (expediente compartido).
 * - Gris: trámite de secretaría sin decisión (actuación, oficio, memorial).
 */
export const TONO_TIPO: Record<string, Tono> = {
  Providencia: "marino",
  Auto: "azul",
  Estado: "ambar",
  Citación: "violeta",
  "Expediente compartido": "verde",
  Actuación: "gris",
  Oficio: "gris",
  Memorial: "gris",
};
export const TONO_ETAPA: Tono[] = ["cielo", "azul", "teal", "ambar", "verde"];

export function Pill({ texto, tono, className = "" }: { texto: string; tono: Tono; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONO[tono]} ${className}`}>
      <span className="size-1.5 rounded-full bg-(--punto)" />
      {texto}
    </span>
  );
}


/**
 * Urgencia de una fecha futura como mapa de calor: rojo = inminente, azul = lejana.
 * Se usa en las audiencias (pills del resumen y puntos del calendario).
 */
export function tonoUrgencia(dias: number): Tono {
  if (dias <= 1) return "rosa";
  if (dias <= 3) return "naranja";
  if (dias <= 5) return "ambar";
  if (dias <= 10) return "cielo";
  return "azul";
}
export const PUNTO_TONO: Partial<Record<Tono, string>> = {
  rosa: "bg-rose-500",
  naranja: "bg-orange-500",
  ambar: "bg-amber-500",
  cielo: "bg-sky-500",
  azul: "bg-blue-600",
};
