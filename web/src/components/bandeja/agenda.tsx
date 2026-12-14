"use client";

import { useState } from "react";
import { Check, ChevronLeft, ChevronRight, Video, MapPin, CircleHelp, ShieldAlert } from "lucide-react";
import { riesgoAudiencia } from "@/lib/alertas";
import { Button } from "@/components/ui/button";
import { ahora, diasHasta, hora, type Audiencia, type Tarea } from "@/lib/data";
import { claveDia } from "./calendario";
import { ModalAudiencia } from "./detalle";
import { PropuestasAudiencia } from "./propuestas";
import { useBandeja } from "./estado";

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const mediodia = (k: string) => `${k}T12:00:00-05:00`;

/** Color de una audiencia en el calendario según cuánto falta. Siempre va con la hora y el nombre. */
function tonoAudiencia(a: Audiencia) {
  const d = diasHasta(a.fecha);
  if (d < 0) return "border-l-slate-300 bg-muted/70 text-muted-foreground";
  if (d <= 1) return "border-l-rose-500 bg-rose-50 text-rose-900 hover:bg-rose-100";
  if (d <= 3) return "border-l-orange-500 bg-orange-50 text-orange-900 hover:bg-orange-100";
  if (d <= 7) return "border-l-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100";
  return "border-l-primary bg-primary/8 text-primary hover:bg-primary/15";
}

/**
 * Agenda a pantalla completa: un calendario mensual con las audiencias y las tareas con fecha.
 * Al tocar una audiencia, su detalle se abre en un modal.
 */
export function AgendaVista() {
  const { busqueda, audiencias, tareas, procesoPorId, seleccion, seleccionar, cambiarTarea, irA } = useBandeja();
  const hoy = claveDia(ahora());
  const abierta = seleccion?.tipo === "audiencia" ? audiencias.find((a) => a.id === seleccion.id) : undefined;

  // El mes inicial es el de la audiencia que llegó seleccionada (desde el resumen, por ejemplo) o el actual.
  const [mes, setMes] = useState(() => {
    const [y, m] = (abierta ? claveDia(abierta.fecha) : hoy).split("-").map(Number);
    return { anio: y, mes: m - 1 };
  });
  const [dia, setDia] = useState<string | null>(null);

  const q = busqueda.trim().toLowerCase();
  const coincide = (procesoId: string, texto: string) => {
    if (!q) return true;
    const p = procesoPorId(procesoId);
    return [texto, p.despacho, p.radicado, p.ciudad, p.clase].some((x) => x?.toLowerCase().includes(q));
  };
  const auds = audiencias.filter((a) => coincide(a.procesoId, a.tipo));
  const tars = tareas.filter((t) => (t.estado === "pendiente" || t.estado === "en_curso") && t.vence && coincide(t.procesoId, t.titulo));
  const vencidas = tars.filter((t) => t.vence! < hoy);

  const porDia = new Map<string, { auds: Audiencia[]; tars: Tarea[] }>();
  const en = (k: string) => porDia.get(k) ?? porDia.set(k, { auds: [], tars: [] }).get(k)!;
  for (const a of auds) en(claveDia(a.fecha)).auds.push(a);
  for (const t of tars) en(t.vence!).tars.push(t);
  for (const v of porDia.values()) v.auds.sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha));

  // Semanas completas de lunes a domingo, con los días del mes anterior y el siguiente en gris.
  const primero = new Date(Date.UTC(mes.anio, mes.mes, 1));
  const desfase = (primero.getUTCDay() + 6) % 7;
  const diasMes = new Date(Date.UTC(mes.anio, mes.mes + 1, 0)).getUTCDate();
  const semanas = Math.ceil((desfase + diasMes) / 7);
  const celdas = Array.from({ length: semanas * 7 }, (_, i) => new Date(Date.UTC(mes.anio, mes.mes, 1 - desfase + i)).toISOString().slice(0, 10));
  const titulo = primero.toLocaleDateString("es-CO", { month: "long", year: "numeric", timeZone: "UTC" });
  const delMes = (k: string) => Number(k.slice(5, 7)) - 1 === mes.mes;

  const mover = (d: number) =>
    setMes(({ anio, mes }) => {
      const m = mes + d;
      return { anio: anio + Math.floor(m / 12), mes: ((m % 12) + 12) % 12 };
    });
  const irHoy = () => {
    const [y, m] = hoy.split("-").map(Number);
    setMes({ anio: y, mes: m - 1 });
    setDia(hoy);
  };

  const enMes = auds.filter((a) => delMes(claveDia(a.fecha)) && claveDia(a.fecha).slice(0, 4) === String(mes.anio)).length;
  const diaSel = dia && porDia.get(dia);

  return (
    <div className="flex h-full min-h-[640px] flex-col">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 md:px-6">
        <div className="mr-auto">
          <h1 className="text-sm font-semibold">Agenda</h1>
          <p className="text-xs text-muted-foreground">
            {enMes} {enMes === 1 ? "audiencia" : "audiencias"} este mes · {tars.length} {tars.length === 1 ? "tarea" : "tareas"} con fecha
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={irHoy}>
            Hoy
          </Button>
          <button onClick={() => mover(-1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Mes anterior">
            <ChevronLeft className="size-4" />
          </button>
          <button onClick={() => mover(1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Mes siguiente">
            <ChevronRight className="size-4" />
          </button>
          <p className="ml-1 min-w-44 text-base font-semibold whitespace-nowrap first-letter:uppercase">{titulo}</p>
        </div>
      </div>

      {/* Audiencias que la IA encontró en los autos: entran a la agenda solo si el abogado las agrega. */}
      <PropuestasAudiencia />

      {vencidas.length > 0 && (
        <button
          onClick={() => irA("tareas")}
          className="flex items-center gap-2 border-b bg-rose-50 px-4 py-2 text-left text-sm text-rose-800 hover:bg-rose-100 md:px-6"
        >
          <span className="size-2 rounded-full bg-rose-500" />
          {vencidas.length} {vencidas.length === 1 ? "tarea vencida" : "tareas vencidas"}: {vencidas.map((t) => t.titulo).join(" · ")}
          <span className="ml-auto shrink-0 text-xs font-medium underline underline-offset-4">Ver en Tareas</span>
        </button>
      )}

      {/* Días de la semana */}
      <div className="grid grid-cols-7 border-b bg-muted/30 text-xs font-medium text-muted-foreground">
        {DIAS.map((d) => (
          <span key={d} className="px-2 py-1.5">
            <span className="md:hidden">{d.slice(0, 1)}</span>
            <span className="hidden md:inline">{d}</span>
          </span>
        ))}
      </div>

      {/* Mes */}
      <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${semanas}, minmax(0, 1fr))` }}>
        {celdas.map((k, i) => {
          const ev = porDia.get(k);
          const esHoy = k === hoy;
          const pasado = k < hoy;
          const fuera = !delMes(k);
          const sel = k === dia;
          const n = (ev?.auds.length ?? 0) + (ev?.tars.length ?? 0);
          return (
            <div
              key={k}
              onClick={() => setDia(sel ? null : k)}
              className={`flex min-h-[72px] min-w-0 cursor-pointer flex-col gap-1 overflow-hidden border-b p-1 md:min-h-[104px] md:p-1.5 ${i % 7 !== 6 ? "border-r" : ""} ${
                fuera ? "bg-muted/40" : pasado ? "bg-muted/15" : "bg-card"
              } ${sel ? "ring-2 ring-primary/40 ring-inset" : ""}`}
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums ${
                  esHoy ? "bg-primary font-semibold text-primary-foreground" : fuera || pasado ? "text-muted-foreground/60" : "font-medium text-foreground"
                }`}
              >
                {Number(k.slice(8))}
              </span>
              {/* En el celular solo puntos; el detalle va debajo del calendario. */}
              {n > 0 && (
                <span className="flex flex-wrap gap-0.5 md:hidden">
                  {ev!.auds.map((a) => (
                    <span key={a.id} className={`size-1.5 rounded-full ${pasado ? "bg-slate-300" : "bg-primary"}`} />
                  ))}
                  {ev!.tars.map((t) => (
                    <span key={t.id} className={`size-1.5 rounded-[1px] ${pasado ? "bg-rose-500" : "bg-slate-500"}`} />
                  ))}
                </span>
              )}
              <div className="hidden min-h-0 flex-1 flex-col gap-1 overflow-y-auto md:flex">
                {ev?.auds.map((a) => (
                  <ChipAudiencia key={a.id} a={a} onAbrir={() => seleccionar({ tipo: "audiencia", id: a.id })} />
                ))}
                {ev?.tars.map((t) => (
                  <ChipTarea key={t.id} t={t} vencida={pasado} onCompletar={() => cambiarTarea(t.id, { estado: "cumplida" })} onAbrir={() => irA("tareas", { tipo: "tarea", id: t.id })} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Celular: lo del día elegido */}
      {dia && (
        <div className="border-t px-4 py-3 md:hidden">
          <p className="mb-2 text-xs font-medium text-muted-foreground first-letter:uppercase">
            {new Date(mediodia(dia)).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Bogota" })}
          </p>
          {!diaSel ? (
            <p className="text-sm text-muted-foreground">Nada en tu agenda ese día.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {diaSel.auds.map((a) => (
                <ChipAudiencia key={a.id} a={a} grande onAbrir={() => seleccionar({ tipo: "audiencia", id: a.id })} />
              ))}
              {diaSel.tars.map((t) => (
                <ChipTarea key={t.id} t={t} vencida={dia < hoy} onCompletar={() => cambiarTarea(t.id, { estado: "cumplida" })} onAbrir={() => irA("tareas", { tipo: "tarea", id: t.id })} />
              ))}
            </div>
          )}
        </div>
      )}

      {abierta && <ModalAudiencia a={abierta} p={procesoPorId(abierta.procesoId)} cerrar={() => seleccionar(null)} />}
    </div>
  );
}

function ChipAudiencia({ a, onAbrir, grande = false }: { a: Audiencia; onAbrir: () => void; grande?: boolean }) {
  const { procesoPorId, audiencias } = useBandeja();
  const riesgo = riesgoAudiencia(procesoPorId(a.procesoId), audiencias, 365)?.audiencia.id === a.id;
  const Icono = a.modalidad === "Virtual" ? Video : a.modalidad === "Presencial" ? MapPin : CircleHelp;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onAbrir();
      }}
      title={`${hora(a.fecha)} · ${a.tipo}${riesgo ? " · el acceso al expediente no estará vigente" : ""}`}
      className={`flex w-full min-w-0 flex-col rounded-[5px] border-l-[3px] px-1.5 py-1 text-left transition-colors ${tonoAudiencia(a)} ${grande ? "py-2 text-sm" : "text-[11px] leading-tight"}`}
    >
      <span className="flex items-center gap-1 font-semibold tabular-nums">
        <Icono className="size-3 shrink-0 opacity-70" />
        {hora(a.fecha)}
        {riesgo && (
          <span title="El expediente no se podrá abrir ese día: revisa el acceso" className="ml-auto">
            <ShieldAlert className="size-3.5 text-red-600" />
          </span>
        )}
      </span>
      <span className="truncate">{a.tipo}</span>
    </button>
  );
}

function ChipTarea({ t, vencida, onCompletar, onAbrir }: { t: Tarea; vencida: boolean; onCompletar: () => void; onAbrir: () => void }) {
  return (
    <div onClick={(e) => e.stopPropagation()} className="group/t flex w-full min-w-0 items-center gap-1.5 rounded-[5px] px-1 py-0.5 text-[11px] leading-tight hover:bg-muted">
      <button
        onClick={onCompletar}
        aria-label={`Marcar como completada: ${t.titulo}`}
        title="Marcar como completada"
        className={`group flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] hover:border-emerald-600 hover:bg-emerald-50 ${vencida ? "border-rose-500" : "border-slate-500"}`}
      >
        <Check className="size-2.5 text-emerald-700 opacity-0 group-hover:opacity-100" strokeWidth={3} />
      </button>
      <button onClick={onAbrir} title={t.titulo} className={`min-w-0 flex-1 truncate text-left ${vencida ? "text-rose-700" : "text-foreground/80"}`}>
        {t.estado === "en_curso" && <span className="font-medium">En curso · </span>}
        {t.titulo}
      </button>
    </div>
  );
}
