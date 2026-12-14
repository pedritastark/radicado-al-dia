"use client";

import { ExternalLink } from "lucide-react";
import { diaMes, type Solicitud } from "@/lib/data";

const VACIO = "Sin decisiones registradas después de este memorial";

/** Una línea para la lista de memoriales: "Después de este memorial: Auto que admite · 3 dic". Null si la API no lo ubicó. */
export function textoDespues(s: Solicitud): string | null {
  const l = s.decisionesPosteriores;
  if (!l) return null;
  if (!l.length) return VACIO;
  const mas = l.length > 1 ? ` y ${l.length - 1} más` : "";
  return `Después de este memorial: ${l[0].nombre} · ${diaMes(l[0].fecha)}${mas}`;
}

/**
 * Decisiones que el despacho registró después del memorial, hasta el siguiente memorial del proceso.
 * Solo tipo, fecha y enlace a la fuente; informativo, sin valoración.
 */
export function DespuesDelMemorial({ s }: { s: Solicitud }) {
  const l = s.decisionesPosteriores;
  if (!l) return null;
  return (
    <section>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Después de este memorial</h2>
      {l.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{VACIO}.</p>
      ) : (
        <ul className="mt-2 divide-y">
          {l.map((d, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 py-2">
              {d.enlace ? (
                <a
                  href={d.enlace}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 items-baseline gap-1.5 text-sm break-words underline-offset-2 hover:underline focus-visible:underline"
                >
                  <span className="min-w-0">{d.nombre}</span>
                  <ExternalLink className="size-3 shrink-0 self-center text-muted-foreground" aria-label="(abre la fuente oficial)" />
                </a>
              ) : (
                <span className="min-w-0 text-sm break-words">{d.nombre}</span>
              )}
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{diaMes(d.fecha)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-muted-foreground">
        Lo que se registró en el proceso después de este memorial y antes del siguiente. Es informativo.
      </p>
    </section>
  );
}
