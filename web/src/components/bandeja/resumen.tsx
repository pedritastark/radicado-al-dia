"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  ETAPAS,
  ahora,
  diaMes,
  diasHasta, solicitudConEtapas,
  fechaLarga,
  hora,
  textoModalidad,
  ultimaFecha,
  type Solicitud,
  type Proceso,
} from "@/lib/data";
import { Calendario, claveDia } from "./calendario";
import { TortaEstados } from "./torta-estados";
import { Pill, type Tono, tonoUrgencia } from "./pill";
import { COLOR_ETAPA } from "@/lib/etapas";
import { tituloNovedad } from "./detalle";
import { useBandeja } from "./estado";
import { LoDeHoy } from "./hoy";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;

// Solo se afirma que es presencial si la fuente lo dice.

export function Resumen() {
  const { irA, procesos, procesoPorId, novedades: todas, solicitudes, audiencias: agenda } = useBandeja();
  const conEtapas = (s: Solicitud) => solicitudConEtapas(s, procesoPorId(s.procesoId));
  const [dia, setDia] = useState<string | null>(null);

  // La más reciente primero, como en la vista de Novedades.
  const novedades = todas.filter((n) => !n.leida).sort((a, b) => +new Date(b.fecha) - +new Date(a.fecha));
  const memoriales = solicitudes
    .filter((s) => s.etapa < ETAPAS.length - 1)
    // Como en novedades: lo que lleva más tiempo quieto va primero.
    .sort((a, b) => +new Date(ultimaFecha(a)) - +new Date(ultimaFecha(b)));
  const semana = useMemo(
    () => agenda.filter((a) => diasHasta(a.fecha) >= 0 && diasHasta(a.fecha) <= 7).sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha)),
    [agenda]
  );
  const audiencias = dia ? agenda.filter((a) => claveDia(a.fecha) === dia) : semana;

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6 lg:h-full lg:min-h-0">
      <h1 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{cap(fechaLarga(ahora().toISOString(), false))}</h1>

      {/* Calendario + indicadores */}
      {/* En el celular solo el estado de los procesos y lo urgente. */}
      <div className="grid shrink-0 grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="hidden min-w-0 lg:col-span-7 lg:block">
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
              const etiqueta: [string, Tono] = [d <= 0 ? "Hoy" : d === 1 ? "Mañana" : `En ${d} días`, tonoUrgencia(d)];
              return (
                <Fila
                  key={a.id}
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

        <div className="min-w-0 lg:col-span-5">
          <TortaEstados procesos={procesos} novedades={todas} onVer={() => irA("procesos")} />
        </div>
      </div>

      {/* Tres tarjetas: novedades, lo de hoy (incluye los accesos en riesgo) y memoriales */}
      <div className="grid grid-cols-1 gap-4 lg:min-h-[260px] lg:flex-1 lg:grid-cols-3">
        <div className="hidden lg:contents">
        <Tarjeta titulo="Novedades de mis procesos" n={novedades.length} ver="Ver todas" onVer={() => irA("novedades")} vacio="Estás al día: no hay novedades sin revisar.">
          {novedades.map((n) => {
            const p = procesoPorId(n.procesoId);
            return (
              <Hito key={n.id} cuando={haceDias(n.fecha)} onClick={() => irA("novedades", { tipo: "novedad", id: n.id })}>
                {p.reserva ? (
                  <>Nueva actuación en un <b>proceso con reserva</b>.</>
                ) : (
                  <>
                    <b>{tituloNovedad(n, p)}</b> en el proceso <b>{nombreProceso(p)}</b>{" "}
                    <span className="text-muted-foreground">· {p.despacho}</span>
                  </>
                )}
              </Hito>
            );
          })}
        </Tarjeta>
        </div>

        <LoDeHoy />

        <div className="hidden lg:contents">
        <Tarjeta titulo="Memoriales en trámite" n={memoriales.length} ver="Ver memoriales" onVer={() => irA("solicitudes")} vacio="No hay memoriales en trámite." lista="divide-y">
          {memoriales.map((s) => {
            const p = procesoPorId(s.procesoId);
            const con = conEtapas(s);
            return (
              <li key={s.id}>
                <button onClick={() => irA("solicitudes", { tipo: "solicitud", id: s.id })} className="group block w-full py-3 text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold group-hover:text-primary">{s.asunto}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{haceDias(ultimaFecha(s))}</span>
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {nombreProceso(p)} · {p.despacho}
                  </span>
                  {con ? (
                    <span className="mt-2.5 grid grid-cols-5" aria-label={`Etapa: ${ETAPAS[s.etapa]}`}>
                      {ETAPAS.map((e, i) => {
                        const hecha = i <= s.etapa;
                        return (
                          <span key={e} className="relative flex flex-col items-center">
                            {i > 0 && <span className={`absolute top-[5px] right-1/2 left-[-50%] h-0.5 ${i <= s.etapa ? COLOR_ETAPA[i].punto : "bg-border"}`} aria-hidden />}
                            <span className={`relative z-10 size-3 rounded-full ring-2 ring-card ${hecha ? COLOR_ETAPA[i].punto : "border-2 border-border bg-card"}`} />
                            <span className={`mt-1 text-[11px] leading-none ${i === s.etapa ? "font-semibold text-foreground" : hecha ? "text-muted-foreground" : "text-muted-foreground/60"}`}>{e}</span>
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span className="mt-2 block text-xs text-muted-foreground">Radicado · la fuente no informa etapas</span>
                  )}
                </button>
              </li>
            );
          })}
        </Tarjeta>
        </div>
      </div>

    </div>
  );
}

/** Las fuentes dan solo la fecha: "Hoy", "Ayer" o "Hace N días". */
function haceDias(iso: string) {
  const d = -diasHasta(iso);
  return d <= 0 ? "Hoy" : d === 1 ? "Ayer" : `Hace ${d} días`;
}

/** Cómo se nombra el proceso en una frase: la clase y el radicado corto. */
const nombreProceso = (p: Proceso) => `${p.reserva ? "Reservado" : p.clase || p.jurisdiccion} ${radCorto(p.radicado)}`;

function Tarjeta({
  titulo,
  n,
  ver,
  onVer,
  vacio,
  lista = "",
  children,
}: {
  titulo: string;
  lista?: string;
  n: number;
  ver: string;
  onVer: () => void;
  vacio: string;
  children: React.ReactNode[];
}) {
  return (
    <section className="flex min-h-[320px] flex-col overflow-hidden rounded-xl border bg-card shadow-sm lg:min-h-0">
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          {titulo}
          <span className="rounded-full bg-muted px-1.5 text-[11px] font-medium leading-5 tabular-nums text-muted-foreground">{n}</span>
        </h2>
        <button onClick={onVer} className="inline-flex shrink-0 items-center gap-1 text-xs text-foreground/70 hover:text-primary">
          {ver} <ArrowUpRight className="size-3.5" />
        </button>
      </div>
      <ol className={`min-h-0 flex-1 overflow-y-auto px-5 pb-4 ${lista}`}>
        {children.length ? children : <p className="py-8 text-center text-sm text-muted-foreground">{vacio}</p>}
      </ol>
    </section>
  );
}

/** Un punto de la línea de tiempo: cuándo, en gris, y la frase de lo que pasó. */
function Hito({ cuando, punto = "bg-primary", onClick, children }: { cuando: string; punto?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <li className="group relative pl-6 [&:last-child>span.linea]:hidden">
      <span className="linea absolute top-3 bottom-0 left-[5px] w-0.5 bg-primary/20" aria-hidden />
      <span className={`absolute top-1.5 left-0 size-3 rounded-full ring-4 ring-card ${punto}`} aria-hidden />
      <button onClick={onClick} className="block w-full rounded-md pb-4 text-left">
        <span className="block text-xs text-muted-foreground">{cuando}</span>
        <span className="mt-0.5 line-clamp-3 text-sm leading-snug text-foreground/90 group-hover:text-foreground [&_b]:font-semibold [&_b]:text-foreground group-hover:[&_b]:text-primary">
          {children}
        </span>
      </button>
    </li>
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
  if (!Icono && !compacta) {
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
      {Icono && (
        <span className="relative flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-foreground/70">
          <Icono className="size-[18px]" />
          {nueva && <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-card" />}
        </span>
      )}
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
