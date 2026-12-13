"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { diaMes, type Novedad, type Proceso } from "@/lib/data";
import { ESTADOS_PROCESALES, clasificar, type EstadoProcesal } from "@/lib/estado-procesal";

/**
 * Paleta sobria, a tono con el azul institucional del encabezado: marino, azul acero, verde pizarra y ladrillo.
 * Validada con scripts/validate_palette.js (skill dataviz): pasa la separación para daltonismo y la de visión normal
 * entre vecinos. Al ser apagada, la identidad la refuerzan la leyenda con cifras y los huecos entre porciones.
 * "Terminados" va en gris claro a propósito: es histórico y no compite con lo activo.
 */
const COLOR: Record<EstadoProcesal, string> = {
  tramite: "#1e3a5f",
  despacho: "#7a9cc6",
  ejecucion: "#3d7d6e",
  alerta: "#a8572e",
  terminado: "#cbd2da",
  sin_datos: "#eef1f4",
};
const ORDEN: EstadoProcesal[] = ["tramite", "despacho", "ejecucion", "alerta", "terminado", "sin_datos"];

const R = 64; // radio medio del anillo
const GROSOR = 18;
const C = 2 * Math.PI * R;
const HUECO = 2; // separación de 2px entre porciones

export function TortaEstados({ procesos, novedades, onVer }: { procesos: Proceso[]; novedades: Novedad[]; onVer: () => void }) {
  const [activo, setActivo] = useState<EstadoProcesal | null>(null);
  const total = procesos.length;
  const clasificados = procesos.map((p) => ({ p, ...clasificar(p, novedades) }));
  const datos = ORDEN.map((k) => {
    const lista = clasificados.filter((c) => c.estado === k);
    return { k, n: lista.length, lista };
  }).filter((d) => d.k !== "sin_datos" || d.n > 0);
  const conDatos = datos.filter((d) => d.n > 0);

  const porciones = conDatos.map((d, i) => ({
    ...d,
    largo: (d.n / total) * C,
    inicio: (conDatos.slice(0, i).reduce((suma, x) => suma + x.n, 0) / total) * C,
  }));

  const foco = activo ? datos.find((d) => d.k === activo)! : null;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border bg-card">
      <div className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
        <h2 className="truncate text-[15px] font-semibold tracking-tight">
          Estado de tus procesos
          <span className="ml-2 text-xs font-normal text-muted-foreground">{total} procesos</span>
        </h2>
        <button onClick={onVer} className="inline-flex shrink-0 items-center gap-1 text-sm text-foreground/80 hover:text-primary">
          Ver procesos <ArrowUpRight className="size-3.5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center gap-5 px-4 py-3">
        {/* Torta (anillo) */}
        <div className="relative shrink-0">
          <svg
            viewBox="0 0 160 160"
            className="size-[150px] -rotate-90"
            role="img"
            aria-label={`Estado de ${total} procesos: ${datos.map((d) => `${ESTADOS_PROCESALES[d.k].corto} ${d.n}`).join(", ")}`}
          >
            {porciones.map((p) => (
              <circle
                key={p.k}
                cx={80}
                cy={80}
                r={R}
                fill="none"
                stroke={COLOR[p.k]}
                strokeWidth={GROSOR}
                strokeDasharray={`${Math.max(0, p.largo - (porciones.length > 1 ? HUECO : 0))} ${C}`}
                strokeDashoffset={-p.inicio}
                opacity={activo && activo !== p.k ? 0.3 : 1}
                className="cursor-pointer transition-opacity duration-150"
                onMouseEnter={() => setActivo(p.k)}
                onMouseLeave={() => setActivo(null)}
              >
                <title>{`${ESTADOS_PROCESALES[p.k].nombre}: ${p.n} (${pct(p.n)} %)`}</title>
              </circle>
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[26px] leading-none font-semibold tabular-nums">{foco ? foco.n : total}</span>
            <span className="mt-1 max-w-[84px] text-[11px] leading-tight text-muted-foreground">
              {foco ? (
                <>
                  {ESTADOS_PROCESALES[foco.k].corto}
                  <span className="block tabular-nums">{pct(foco.n)} %</span>
                </>
              ) : (
                "procesos"
              )}
            </span>
          </div>
        </div>

        {/* Leyenda con cifras: la identidad nunca depende solo del color */}
        <ul className="min-w-0 flex-1 space-y-0.5">
          {datos.map((d) => (
            <li key={d.k}>
              <button
                onMouseEnter={() => setActivo(d.k)}
                onMouseLeave={() => setActivo(null)}
                onFocus={() => setActivo(d.k)}
                onBlur={() => setActivo(null)}
                title={`${ESTADOS_PROCESALES[d.k].incluye}${d.lista.length ? `\n\n${d.lista.map((c) => `· ${c.p.despacho}${c.por ? ` — ${c.por.titulo} (${diaMes(c.por.fecha)})` : ""}`).join("\n")}` : ""}`}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] transition-colors ${activo === d.k ? "bg-muted" : ""} ${activo && activo !== d.k ? "text-muted-foreground" : ""}`}
              >
                <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: COLOR[d.k] }} />
                <span className="min-w-0 flex-1 truncate">{ESTADOS_PROCESALES[d.k].corto}</span>
                <span className="font-medium tabular-nums">{d.n}</span>
                <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{pct(d.n)} %</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Detalle de la categoría en foco */}
      <p className="min-h-[3.25rem] border-t px-4 py-2 text-xs leading-snug text-muted-foreground">
        {foco ? (
          <>
            <span className="font-medium text-foreground">{ESTADOS_PROCESALES[foco.k].nombre}.</span> {ESTADOS_PROCESALES[foco.k].incluye}
          </>
        ) : (
          "Pasa el cursor por una porción o categoría para ver qué incluye. Se deduce del tipo de la última actuación."
        )}
      </p>
    </section>
  );
}
