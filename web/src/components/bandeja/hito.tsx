import { ExternalLink } from "lucide-react";
import { diaMes, type Proceso } from "@/lib/data";

// "En qué va" un proceso: la última decisión y, si aplica, cuánto lleva al despacho.
// Solo nombra actuaciones oficiales con su fecha. Los días al despacho son calendario y solo informan: no son un término.

/** El nombre tal como lo registró la fuente, en mayúscula inicial y con un solo espacio entre palabras. */
const nombre = (s: string) => {
  const t = s.trim().replace(/\s+/g, " ");
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
};

const textoDias = (n: number) => (n === 0 ? "Al despacho desde hoy" : `Al despacho hace ${n} ${n === 1 ? "día" : "días"}`);

/**
 * Una línea discreta para la lista de procesos. Sin hito (o con reserva), no se muestra nada.
 * "Al despacho" va primero: en el celular la línea se corta por la derecha y es lo que más dice.
 */
export function LineaHito({ p }: { p: Proceso }) {
  const h = p.reserva ? undefined : p.hito;
  if (!h?.ultimaDecision && !h?.alDespacho) return null;
  const d = h.ultimaDecision;
  const decision = d && `Última decisión: ${nombre(d.nombre)} · ${diaMes(d.fecha)}`;
  return (
    <span className="block truncate" title={[h.alDespacho && textoDias(h.alDespacho.dias), decision].filter(Boolean).join(" · ")}>
      {h.alDespacho && <span className="font-medium text-foreground/80">{textoDias(h.alDespacho.dias)}</span>}
      {d && h.alDespacho && " · "}
      {decision}
    </span>
  );
}

/** Lo mismo en la ficha del proceso, con el enlace a la decisión y la aclaración de que no es un término. */
export function HitoFicha({ p }: { p: Proceso }) {
  const h = p.reserva ? undefined : p.hito;
  if (!h?.ultimaDecision && !h?.alDespacho) return null;
  const d = h.ultimaDecision;
  return (
    <div className="mx-auto max-w-xl space-y-0.5 text-sm text-muted-foreground">
      {d && (
        <p className="break-words">
          Última decisión: <span className="text-foreground">{nombre(d.nombre)}</span> · {diaMes(d.fecha)}
          {d.enlace && " "}
          {d.enlace && (
            <a
              href={d.enlace}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 whitespace-nowrap text-primary underline-offset-2 hover:underline"
            >
              Ver en la fuente <ExternalLink className="size-3" />
            </a>
          )}
        </p>
      )}
      {h.alDespacho && (
        <p title="Días calendario desde la actuación «Al despacho». Es informativo: LitiGO no calcula términos.">
          <span className="font-medium text-foreground">{textoDias(h.alDespacho.dias)}</span> · desde el {diaMes(h.alDespacho.desde)}, sin
          una decisión registrada después
        </p>
      )}
    </div>
  );
}
