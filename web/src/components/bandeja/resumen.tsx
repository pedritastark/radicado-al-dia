"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, CalendarClock, Landmark, Video } from "lucide-react";
import {
  ETAPAS,
  ahora,
  diaMes,
  diasHasta,
  tieneEtapas,
  fechaLarga,
  hora,
  primeraFecha,
  textoModalidad,
  ultimaFecha,
  type Audiencia,
  type Solicitud,
} from "@/lib/data";
import { Calendario, claveDia } from "./calendario";
import { TortaEstados } from "./torta-estados";
import { Pill, TONO_ETAPA, TONO_TIPO, type Tono } from "./pill";
import { useBandeja, type Carpeta } from "./estado";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;

// Solo se afirma que es presencial si la fuente lo dice.
const ICONO_MODALIDAD: Record<Audiencia["modalidad"], React.ElementType> = { Virtual: Video, Presencial: Landmark, "Sin confirmar": CalendarClock };

type Pestana = "accesos" | "novedades" | "memoriales";

export function Resumen() {
  const { irA, procesos, procesoPorId, novedades: todas, solicitudes, audiencias: agenda } = useBandeja();
  const conEtapas = (s: Solicitud) => tieneEtapas(procesoPorId(s.procesoId));
  const [dia, setDia] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("accesos");

  const accesos = procesos
    .filter((p) => p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer")
    .sort((a, b) => a.acceso.vence!.localeCompare(b.acceso.vence!));
  const novedades = todas.filter((n) => !n.leida).sort((a, b) => +new Date(b.fecha) - +new Date(a.fecha));
  const memoriales = solicitudes
    .filter((s) => s.etapa < ETAPAS.length - 1)
    .sort((a, b) => +new Date(ultimaFecha(b)) - +new Date(ultimaFecha(a)));
  const semana = useMemo(
    () => agenda.filter((a) => diasHasta(a.fecha) >= 0 && diasHasta(a.fecha) <= 7).sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha)),
    [agenda]
  );
  const audiencias = dia ? agenda.filter((a) => claveDia(a.fecha) === dia) : semana;
  const accesosPendientes = accesos.filter((p) => !p.solicitudAcceso);

  const pestanas: { id: Pestana; nombre: string; n: number; ver: string; carpeta: Carpeta }[] = [
    { id: "accesos", nombre: "Accesos que requieren acción", n: accesosPendientes.length, ver: "Ver expedientes", carpeta: "expedientes" },
    { id: "novedades", nombre: "Novedades sin revisar", n: novedades.length, ver: "Ver novedades", carpeta: "novedades" },
    { id: "memoriales", nombre: "Memoriales en trámite", n: memoriales.length, ver: "Ver solicitudes", carpeta: "solicitudes" },
  ];
  const actual = pestanas.find((p) => p.id === pestana)!;

  const filas =
    pestana === "accesos"
      ? accesos.map((p) => {
          const d = diasHasta(p.acceso.vence!);
          const f = diaMes(p.acceso.vence!);
          const etiqueta: [string, Tono] = p.solicitudAcceso
            ? ["Acceso solicitado", "gris"]
            : p.acceso.estado === "vencido"
              ? [`Venció el ${f}`, "rosa"]
              : d <= 1
                ? [`${d === 1 ? "Vence mañana" : "Vence hoy"} (${f})`, "naranja"]
                : [`Vence en ${d} días (${f})`, "ambar"];
          return (
            <Fila
              key={p.id}
              titulo={p.despacho}
              codigo={radCorto(p.radicado)}
              etiqueta={etiqueta}
              onClick={() => irA("expedientes", { tipo: "proceso", id: p.id })}
            />
          );
        })
      : pestana === "novedades"
        ? novedades.map((n) => {
            const p = procesoPorId(n.procesoId);
            return (
              <Fila
                key={n.id}
                titulo={p.reserva ? "Proceso con reserva" : p.despacho}
                codigo={radCorto(p.radicado)}
                etiqueta={[`${n.tipo} · ${diaMes(n.fecha)}`, TONO_TIPO[n.tipo] ?? "gris"]}
                nueva
                onClick={() => irA("novedades", { tipo: "novedad", id: n.id })}
              />
            );
          })
        : memoriales.map((s) => {
            const p = procesoPorId(s.procesoId);
            const reciente = +new Date(ultimaFecha(s)) > +ahora() - 48 * 3600000;
            return (
              <Fila
                key={s.id}
                titulo={s.asunto}
                codigo={radCorto(p.radicado)}
                etiqueta={conEtapas(s) ? [`${ETAPAS[s.etapa]} · ${diaMes(ultimaFecha(s))}`, TONO_ETAPA[s.etapa]] : [`Sin seguimiento · ${diaMes(primeraFecha(s))}`, "gris"]}
                nueva={reciente}
                onClick={() => irA("solicitudes", { tipo: "solicitud", id: s.id })}
              />
            );
          });

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6 lg:h-full lg:min-h-0">
      <h1 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{cap(fechaLarga(ahora().toISOString(), false))}</h1>

      {/* Calendario + indicadores */}
      <div className="grid shrink-0 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Panel
            titulo="Audiencias"
            nota={dia ? cap(fechaLarga(`${dia}T12:00:00-05:00`, false)) : "próximos 7 días"}
            accion={dia ? "Ver la semana" : "Ver agenda"}
            onAccion={() => (dia ? setDia(null) : irA("agenda"))}
            className="h-full"
            lateral={<Calendario audiencias={agenda} seleccionado={dia} onSeleccionar={setDia} compacto />}
            vacio="No hay audiencias ese día."
          >
            {audiencias.map((a) => {
              const p = procesoPorId(a.procesoId);
              const d = diasHasta(a.fecha);
              const etiqueta: [string, Tono] = d <= 3 ? [d === 0 ? "Hoy" : d === 1 ? "Mañana" : `En ${d} días`, "naranja"] : [`En ${d} días`, "violeta"];
              return (
                <Fila
                  key={a.id}
                  icono={ICONO_MODALIDAD[a.modalidad]}
                  titulo={a.tipo}
                  sub={`${p.despacho} · ${textoModalidad(a)}`}
                  etiqueta={etiqueta}
                  fecha={diaMes(a.fecha)}
                  fecha2={hora(a.fecha)}
                  compacta
                  onClick={() => irA("agenda", { tipo: "audiencia", id: a.id })}
                />
              );
            })}
          </Panel>
        </div>

        <div className="lg:col-span-5">
          <TortaEstados procesos={procesos} novedades={todas} onVer={() => irA("procesos")} />
        </div>
      </div>

      {/* Panel único con pestañas */}
      <section className="flex min-h-[420px] flex-col overflow-hidden rounded-lg border bg-card lg:min-h-[220px] lg:flex-1">
        <div className="flex items-end justify-between gap-3 border-b px-2">
          <div role="tablist" className="flex overflow-x-auto">
            {pestanas.map((p) => (
              <button
                key={p.id}
                role="tab"
                aria-selected={pestana === p.id}
                onClick={() => setPestana(p.id)}
                className={`flex items-center gap-2 border-b-2 px-3 py-3 text-sm whitespace-nowrap transition-colors ${
                  pestana === p.id ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.nombre}
                <span
                  className={`rounded-full px-1.5 text-[11px] font-medium tabular-nums leading-5 ${
                    pestana === p.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {p.n}
                </span>
              </button>
            ))}
          </div>
          <button onClick={() => irA(actual.carpeta)} className="mb-3 hidden shrink-0 items-center gap-1 px-2 text-sm text-foreground/80 hover:text-primary sm:inline-flex">
            {actual.ver} <ArrowUpRight className="size-3.5" />
          </button>
        </div>
        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto [&>button:nth-child(even)]:bg-slate-100/80 [&>button:hover]:bg-slate-200/60">
          {filas.length ? filas : <p className="px-4 py-8 text-center text-sm text-muted-foreground">Nada pendiente aquí.</p>}
        </div>
      </section>

    </div>
  );
}

function Panel({
  titulo,
  nota,
  accion,
  onAccion,
  lateral,
  vacio = "Nada pendiente.",
  className = "",
  children,
}: {
  titulo: string;
  nota?: string;
  accion: string;
  onAccion: () => void;
  lateral?: React.ReactNode;
  vacio?: string;
  className?: string;
  children: React.ReactNode[];
}) {
  return (
    <section className={`flex min-h-0 flex-col overflow-hidden rounded-lg border bg-card ${className}`}>
      <div className="flex items-baseline justify-between gap-3 border-b px-4 py-3">
        <h2 className="truncate text-[15px] font-semibold tracking-tight">
          {titulo}
          {nota && <span className="ml-2 text-xs font-normal text-muted-foreground">{nota}</span>}
        </h2>
        <button onClick={onAccion} className="inline-flex shrink-0 items-center gap-1 text-sm text-foreground/80 hover:text-primary">
          {accion} <ArrowUpRight className="size-3.5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        {lateral && <div className="shrink-0 border-b px-4 py-3 sm:w-[260px] sm:border-r sm:border-b-0">{lateral}</div>}
        <div className="min-h-0 flex-1 divide-y overflow-y-auto">
          {children.length ? children : <p className="px-4 py-6 text-center text-sm text-muted-foreground">{vacio}</p>}
        </div>
      </div>
    </section>
  );
}

function Fila({
  icono: Icono,
  titulo,
  codigo,
  sub,
  etiqueta,
  fecha,
  fecha2,
  nueva,
  compacta,
  onClick,
}: {
  icono?: React.ElementType;
  titulo: string;
  codigo?: string;
  sub?: string;
  etiqueta: [string, Tono];
  fecha?: string;
  fecha2?: string;
  nueva?: boolean;
  compacta?: boolean;
  onClick: () => void;
}) {
  if (!Icono) {
    // Fila simple: radicado corto, nombre y la pill. Sin ícono ni línea secundaria.
    return (
      <button onClick={onClick} className="group flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50">
        <span className={`size-2 shrink-0 rounded-full ${nueva ? "bg-primary" : "bg-transparent"}`} aria-label={nueva ? "Nueva" : undefined} />
        {codigo && <span className="w-[5.5rem] shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{codigo}</span>}
        <span className={`min-w-0 flex-1 truncate text-sm group-hover:text-primary ${nueva ? "font-semibold" : "font-medium"}`}>{titulo}</span>
        <Pill texto={etiqueta[0]} tono={etiqueta[1]} />
      </button>
    );
  }
  return (
    <button onClick={onClick} className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/50">
      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground/70">
        <Icono className="size-[18px]" />
        {nueva && <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-card" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium group-hover:text-primary">{titulo}</span>
          {codigo && <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{codigo}</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        {compacta && (
          <span className="mt-1.5 flex items-center gap-2">
            <Pill texto={etiqueta[0]} tono={etiqueta[1]} className="px-2 text-[11px]" />
            <span className="text-xs tabular-nums text-foreground/80">
              {fecha} · {fecha2}
            </span>
          </span>
        )}
      </span>
      {compacta ? null : (
        <Pill texto={etiqueta[0]} tono={etiqueta[1]} className="hidden sm:inline-flex" />
      )}
    </button>
  );
}
