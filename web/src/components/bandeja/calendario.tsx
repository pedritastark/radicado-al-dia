"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ahora, diasHasta, type Audiencia, type Tarea } from "@/lib/data";
import { PUNTO_TONO, tonoUrgencia } from "./pill";

const TZ = "America/Bogota";
export const claveDia = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];

/** Calendario mensual compacto. Marca hoy, la ventana de 7 días y los días con audiencias. */
export function Calendario({
  audiencias,
  tareas = [],
  seleccionado,
  onSeleccionar,
  ventana = 7,
  compacto = false,
}: {
  audiencias: Audiencia[];
  /** Tareas abiertas con fecha: se marcan con un cuadrito, distinto del punto de las audiencias. */
  tareas?: Tarea[];
  seleccionado: string | null;
  onSeleccionar: (dia: string | null) => void;
  ventana?: number;
  compacto?: boolean;
}) {
  const hoy = claveDia(ahora());
  const [anio0, mes0] = hoy.split("-").map(Number);
  const [mes, setMes] = useState({ anio: anio0, mes: mes0 - 1 });

  const porDia = new Map<string, Audiencia[]>();
  for (const a of audiencias) {
    const k = claveDia(a.fecha);
    porDia.set(k, [...(porDia.get(k) ?? []), a]);
  }

  const tareasDia = new Map<string, number>();
  for (const t of tareas) if (t.vence) tareasDia.set(t.vence, (tareasDia.get(t.vence) ?? 0) + 1);

  const primero = new Date(Date.UTC(mes.anio, mes.mes, 1));
  const desfase = (primero.getUTCDay() + 6) % 7; // lunes = 0
  const diasMes = new Date(Date.UTC(mes.anio, mes.mes + 1, 0)).getUTCDate();
  const celdas: (string | null)[] = [
    ...Array(desfase).fill(null),
    ...Array.from({ length: diasMes }, (_, i) => `${mes.anio}-${String(mes.mes + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`),
  ];
  const finVentana = claveDia(new Date(ahora().getTime() + ventana * 86400000));
  const titulo = primero.toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });

  const mover = (d: number) =>
    setMes(({ anio, mes }) => {
      const m = mes + d;
      return { anio: anio + Math.floor(m / 12), mes: ((m % 12) + 12) % 12 };
    });

  return (
    <div className="select-none">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium first-letter:uppercase">{titulo}</p>
        <div className="flex">
          <button onClick={() => mover(-1)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Mes anterior">
            <ChevronLeft className="size-4" />
          </button>
          <button onClick={() => mover(1)} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Mes siguiente">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className={`${compacto ? "mt-2" : "mt-3"} grid grid-cols-7 text-center text-[11px] text-muted-foreground`}>
        {DIAS.map((d, i) => (
          <span key={i} className="pb-1.5">{d}</span>
        ))}
      </div>
      <div className={`grid grid-cols-7 text-center ${compacto ? "gap-y-0" : "gap-y-1"}`}>
        {celdas.map((k, i) => {
          if (!k) return <span key={`v${i}`} />;
          const n = porDia.get(k)?.length ?? 0;
          const nt = tareasDia.get(k) ?? 0;
          const esHoy = k === hoy;
          const enVentana = k >= hoy && k <= finVentana;
          const sel = k === seleccionado;
          const pasado = k < hoy;
          return (
            <button
              key={k}
              onClick={() => onSeleccionar(sel ? null : k)}
              aria-pressed={sel}
              aria-label={`${k}${n ? `, ${n} audiencia${n > 1 ? "s" : ""}` : ""}${nt ? `, ${nt} tarea${nt > 1 ? "s" : ""}` : ""}`}
              className={`relative mx-auto flex ${compacto ? "size-[30px] text-[13px]" : "size-9 text-sm"} flex-col items-center justify-center rounded-full tabular-nums transition-colors ${
                sel
                  ? "bg-primary text-primary-foreground"
                  : enVentana
                    ? "bg-accent text-foreground hover:bg-primary/20"
                    : pasado
                      ? "text-muted-foreground/50 hover:bg-muted"
                      : "hover:bg-muted"
              } ${esHoy && !sel ? "font-semibold ring-1 ring-primary ring-inset" : ""} ${n ? "font-medium" : ""}`}
            >
              {Number(k.slice(8))}
              {(n > 0 || nt > 0) && (
                <span className={`absolute ${compacto ? "bottom-0.5" : "bottom-1"} flex items-center gap-0.5`}>
                  {Array.from({ length: Math.min(n, 3) }).map((_, j) => (
                    <span key={j} className={`size-1 rounded-full ${sel ? "bg-primary-foreground" : pasado ? "bg-muted-foreground/50" : PUNTO_TONO[tonoUrgencia(diasHasta(porDia.get(k)![0].fecha))]}`} />
                  ))}
                  {nt > 0 && <span className={`size-[5px] rounded-[1px] ${sel ? "bg-primary-foreground" : pasado ? "bg-rose-600" : "bg-slate-600"}`} />}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
