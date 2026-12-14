"use client";

import { useState } from "react";
import { ArrowUpDown, ChevronDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuItem,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ETAPAS,
  ORDEN_ACCESO,
  diaMes,
  diasHasta, solicitudConEtapas,
  fechaCorta,
  formatoRadicado,
  primeraFecha,
  textoAcceso,
  ultimaFecha,
  type Proceso,
  type Solicitud,
  NOMBRE_SISTEMA,
  sistemaExpediente,
} from "@/lib/data";
import { COLOR_ETAPA } from "@/lib/etapas";
import { clasificar, ultimaActuacionDe } from "@/lib/estado-procesal";
import { CAMPOS_UBICACION, ubicacion, type CampoUbicacion } from "@/lib/ubicacion";
import { Estrella, FiltroDestacados, IndicadorAcceso, useBandeja, type Seleccion } from "./estado";
import { textoDespues } from "./decisiones-memorial";
import { LineaHito } from "./hito";

export function coincide(p: Proceso, q: string, extra = "") {
  if (!q) return true;
  const t = q.toLowerCase().replace(/[\s-]/g, "");
  const hay = `${p.radicado} ${p.despacho} ${p.ciudad} ${extra}`
    .toLowerCase()
    .replace(/[\s-]/g, "");
  return hay.includes(t);
}

function Fila({
  sel,
  nueva = false,
  titulo,
  fecha,
  linea2,
  linea3,
  linea4,
  accion,
  hito,
}: {
  sel: Seleccion;
  nueva?: boolean;
  titulo: React.ReactNode;
  fecha?: React.ReactNode;
  linea2: React.ReactNode;
  linea3?: React.ReactNode;
  linea4?: React.ReactNode;
  /** Botón al lado derecho de la fila (por ejemplo, la estrella). */
  accion?: React.ReactNode;
  /** En qué va el proceso: última decisión y días al despacho. */
  hito?: React.ReactNode;
}) {
  const { seleccion, seleccionar } = useBandeja();
  const activa = seleccion?.tipo === sel?.tipo && seleccion?.id === sel?.id;
  const fila = (
    <button
      onClick={() => seleccionar(sel)}
      data-activa={activa || undefined}
      className={`group relative flex w-full gap-3 border-b py-3 pl-4 text-left transition-colors hover:bg-muted/60 data-activa:bg-accent ${accion ? "pr-12" : "pr-4"}`}
    >
      <span className="absolute inset-y-0 left-0 w-0.5 bg-primary opacity-0 group-data-activa:opacity-100" />
      <span className="mt-1.5 flex w-2 shrink-0 justify-center">
        {nueva && <span className="size-2 rounded-full bg-primary" aria-label="Nueva" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className={`truncate text-sm ${nueva ? "font-semibold text-foreground" : "text-foreground/85"}`}>{titulo}</span>
          {fecha && <span className={`shrink-0 text-xs tabular-nums ${nueva ? "font-medium text-foreground" : "text-muted-foreground"}`}>{fecha}</span>}
        </span>
        <span className={`mt-0.5 block truncate text-sm ${nueva ? "text-foreground" : "text-muted-foreground"}`}>{linea2}</span>
        {hito && <span className="mt-1 block truncate text-xs text-muted-foreground">{hito}</span>}
        {linea3 && <span className="mt-1 block truncate text-xs text-muted-foreground">{linea3}</span>}
        {linea4 && <span className="mt-1 block truncate text-xs text-muted-foreground">{linea4}</span>}
      </span>
    </button>
  );
  if (!accion) return fila;
  return (
    <div className="relative">
      {fila}
      <span className="absolute top-1/2 right-2 -translate-y-1/2">{accion}</span>
    </div>
  );
}

function Encabezado({ titulo, detalle, children }: { titulo: string; detalle?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">{titulo}</h2>
        {detalle && <p className="text-xs text-muted-foreground">{detalle}</p>}
      </div>
      {children}
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{texto}</p>;
}

const Radicado = ({ r }: { r: string }) => <span className="font-mono">{formatoRadicado(r)}</span>;

const FILTROS_ACCESO: Record<string, { nombre: string; punto: string }> = {
  todos: { nombre: "Todos", punto: "bg-slate-300" },
  por_vencer: { nombre: "Por vencer", punto: "bg-amber-500" },
  vencido: { nombre: "Vencidos", punto: "bg-red-600" },
  sin_acceso: { nombre: "Sin acceso", punto: "ring-1 ring-inset ring-muted-foreground/60" },
};

type Agrupar = "vencimiento" | CampoUbicacion;
const AGRUPAR: Record<Agrupar, string> = { vencimiento: "Urgencia del acceso", ...CAMPOS_UBICACION };
const compararAcceso = (a: Proceso, b: Proceso) =>
  ORDEN_ACCESO[a.acceso.estado] - ORDEN_ACCESO[b.acceso.estado] || (a.acceso.vence ?? "").localeCompare(b.acceso.vence ?? "");

type Etapa = "activos" | "terminados" | "todos";
const ETAPAS_LISTA: [Etapa, string, string][] = [
  ["todos", "Todos", "Todos los procesos"],
  ["activos", "Activos", "En trámite, al despacho, en ejecución o con alerta"],
  ["terminados", "Terminados", "Terminados o archivados"],
];

/**
 * Procesos: una fila por proceso con el estado del caso y el de su expediente.
 * Filtros: etapa procesal (como la torta del Resumen) y acceso al expediente (vigente, por vencer, vencido, sin acceso).
 * Por defecto se agrupa por circuito judicial.
 */
export function ListaProcesos() {
  const { busqueda, procesos: todos, novedades, tareas, soloDestacados } = useBandeja();
  // Con el filtro de estrella, todo (conteos incluidos) se calcula sobre los destacados.
  const procesos = soloDestacados ? todos.filter((p) => p.destacado) : todos;
  const [filtro, setFiltro] = useState("todos");
  // Por defecto solo lo activo: lo terminado o archivado no pide seguimiento diario.
  const [etapa, setEtapa] = useState<Etapa>("activos");
  const [agrupar, setAgrupar] = useState<Agrupar>("circuito");
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());

  const info = new Map(
    procesos.map((p) => {
      const { estado, terminado } = clasificar(p, novedades, tareas);
      const ultima = ultimaActuacionDe(p, novedades);
      const sinLeer = novedades.filter((n) => n.procesoId === p.id && !n.leida && !n.archivada).length;
      return [p.id, { estado, terminado: !!terminado, ultima, sinLeer }];
    })
  );
  const de = (p: Proceso) => info.get(p.id)!;
  const urgente = (p: Proceso) => (p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && !p.solicitudAcceso;
  // Primero lo que tiene el acceso en riesgo, luego lo que tiene novedades sin leer, luego lo que se movió más recientemente.
  const comparar = (a: Proceso, b: Proceso) =>
    agrupar === "vencimiento"
      ? compararAcceso(a, b)
      : Number(!!b.destacado) - Number(!!a.destacado) ||
        Number(urgente(b)) - Number(urgente(a)) ||
        compararAcceso(a, b) * Number(urgente(a) && urgente(b)) ||
        Number(de(b).sinLeer > 0) - Number(de(a).sinLeer > 0) ||
        (de(b).ultima?.fecha ?? "").localeCompare(de(a).ultima?.fecha ?? "");

  const enEtapa = (p: Proceso, e: Etapa) => e === "todos" || de(p).terminado === (e === "terminados");
  const porEtapa = (p: Proceso) => enEtapa(p, etapa);
  const porAcceso = (p: Proceso) => filtro === "todos" || p.acceso.estado === filtro;
  const items = procesos.filter((p) => coincide(p, busqueda)).filter(porEtapa).filter(porAcceso).sort(comparar);
  // Cada filtro cuenta dentro de lo que deja el otro.
  const cuenta = (e: string) => procesos.filter(porEtapa).filter((p) => p.acceso.estado === e).length;
  const cuentaEtapa = (e: Etapa) => procesos.filter(porAcceso).filter((p) => enEtapa(p, e)).length;

  // Grupos en orden alfabético; "No aplica" va al final.
  const grupos: [string, Proceso[]][] =
    agrupar === "vencimiento"
      ? [["", items]]
      : [...Map.groupBy(items, (p) => ubicacion(p)[agrupar])].sort(([a], [b]) =>
          a.startsWith("No aplica") !== b.startsWith("No aplica") ? (a.startsWith("No aplica") ? 1 : -1) : a.localeCompare(b, "es"),
        );


  const fila = (p: Proceso) => {
    const { ultima, sinLeer } = de(p);
    return (
      <Fila
        key={p.id}
        sel={{ tipo: "proceso", id: p.id }}
        nueva={sinLeer > 0}
        titulo={p.despacho}
        fecha={ultima ? fechaCorta(ultima.fecha) : undefined}
        accion={<Estrella procesoId={p.id} />}
        linea2={p.reserva ? "Proceso con reserva" : ultima ? ultima.titulo : "Sin actuaciones registradas en las fuentes"}
        hito={!p.reserva && (p.hito?.ultimaDecision || p.hito?.alDespacho) ? <LineaHito p={p} /> : undefined}
        linea3={
          <span className="flex items-center gap-1.5">
            <Radicado r={p.radicado} />
            {sinLeer > 0 && (
              <>
                <span>·</span>
                <span className="font-medium text-primary">{sinLeer} sin leer</span>
              </>
            )}
          </span>
        }
        linea4={
          p.solicitudAcceso ? (
            <span>
              {NOMBRE_SISTEMA[sistemaExpediente(p)]} · Nuevo acceso solicitado, esperando al despacho
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <IndicadorAcceso estado={p.acceso.estado}>{textoAcceso(p)}</IndicadorAcceso>
              <span>· Expediente en {NOMBRE_SISTEMA[sistemaExpediente(p)]}</span>
            </span>
          )
        }
      />
    );
  };

  return (
    <>
      <Encabezado titulo="Procesos" detalle={`${procesos.length} procesos en ${new Set(procesos.map((p) => p.despacho)).size} despachos`}>
      </Encabezado>
      {/* Un solo filtro: etapa, acceso al expediente y cómo organizar la lista */}
      <div className="flex gap-2 border-b px-3 py-2.5">
        <FiltroDestacados cuantos={todos.filter((p) => p.destacado).length} />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-background px-3 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-muted/50">
            <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{ETAPAS_LISTA.find(([k]) => k === etapa)![1]}</span>
              {filtro !== "todos" && <span className="text-foreground/80"> · {FILTROS_ACCESO[filtro].nombre}</span>}
              <span className="text-muted-foreground"> · {AGRUPAR[agrupar]}</span>
            </span>
            <span className="tabular-nums text-xs text-muted-foreground">{items.length}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-(--anchor-width) min-w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Etapa del proceso</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={etapa} onValueChange={(v) => setEtapa(v as Etapa)}>
                {ETAPAS_LISTA.map(([k, nombre, ayuda]) => (
                  <DropdownMenuRadioItem key={k} value={k} title={ayuda}>
                    {nombre}
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{cuentaEtapa(k)}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Acceso al expediente</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={filtro} onValueChange={(v) => setFiltro(String(v))}>
                {Object.entries(FILTROS_ACCESO).map(([k, f]) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    <span className={`size-2 shrink-0 rounded-full ${f.punto}`} />
                    {k === "todos" ? "Todos los accesos" : f.nombre}
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{k === "todos" ? procesos.filter(porEtapa).length : cuenta(k)}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Organizar por</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={agrupar}
                onValueChange={(v) => {
                  setAgrupar(v as Agrupar);
                  setCerrados(new Set());
                }}
              >
                {Object.entries(AGRUPAR).map(([k, v]) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    {v}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            {(etapa !== "activos" || filtro !== "todos" || agrupar !== "circuito") && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setEtapa("activos");
                    setFiltro("todos");
                    setAgrupar("circuito");
                    setCerrados(new Set());
                  }}
                >
                  <RotateCcw /> Restablecer
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {items.length === 0 && <Vacio texto={soloDestacados && !procesos.length ? "Aún no tienes procesos destacados. Toca la estrella de un proceso para destacarlo." : "Ningún proceso coincide con estos filtros."} />}
      {agrupar === "vencimiento"
        ? items.map(fila)
        : grupos.map(([g, lista]) => {
            const cerrado = cerrados.has(g);
            return (
              <section key={g}>
                <button
                  onClick={() =>
                    setCerrados((prev) => {
                      const n = new Set(prev);
                      if (n.has(g)) n.delete(g);
                      else n.add(g);
                      return n;
                    })
                  }
                  aria-expanded={!cerrado}
                  className="sticky top-0 z-10 flex w-full items-center gap-1.5 border-b bg-muted/80 px-3 py-1.5 text-left text-xs font-semibold backdrop-blur hover:bg-muted"
                >
                  <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${cerrado ? "-rotate-90" : ""}`} />
                  <span className="truncate">{agrupar === "circuito" && !g.startsWith("No aplica") ? `Circuito de ${g}` : agrupar === "distrito" && !g.startsWith("Nacional") ? `Distrito de ${g}` : g}</span>
                  <span className="font-normal text-muted-foreground">· {lista.length}</span>
                </button>
                {!cerrado && lista.map(fila)}
              </section>
            );
          })}
    </>
  );
}


const ORDENES = {
  reciente: "Último movimiento, más reciente",
  quieto: "Más tiempo sin movimiento",
  radicacion: "Fecha de radicación, más antigua",
  etapa: "Etapa, de menos a más avanzada",
  despacho: "Despacho, A a Z",
} as const;
type Orden = keyof typeof ORDENES;

const diasDesde = (iso: string) => Math.max(0, -diasHasta(iso));

export function ListaSolicitudes() {
  const { busqueda, solicitudes, procesoPorId } = useBandeja();
  const conEtapas = (s: Solicitud) => solicitudConEtapas(s, procesoPorId(s.procesoId));
  const [etapa, setEtapa] = useState("todas");
  const [orden, setOrden] = useState<Orden>("reciente");

  const base = solicitudes.filter((s) => coincide(procesoPorId(s.procesoId), busqueda, s.asunto));
  const ultimo = (s: Solicitud) => +new Date(ultimaFecha(s));
  const items = base
    .filter((s) => etapa === "todas" || (etapa === "sin" ? !conEtapas(s) : conEtapas(s) && s.etapa === Number(etapa)))
    .sort((a, b) => {
      switch (orden) {
        case "quieto":
          return ultimo(a) - ultimo(b);
        case "radicacion":
          return +new Date(primeraFecha(a)) - +new Date(primeraFecha(b));
        case "etapa":
          return a.etapa - b.etapa || ultimo(b) - ultimo(a);
        case "despacho":
          return procesoPorId(a.procesoId).despacho.localeCompare(procesoPorId(b.procesoId).despacho, "es");
        default:
          return ultimo(b) - ultimo(a);
      }
    });
  const enTramite = solicitudes.filter((s) => s.etapa < ETAPAS.length - 1).length;

  return (
    <>
      <Encabezado titulo="Memoriales" detalle={`${enTramite} en trámite`}>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Ordenar: ${ORDENES[orden]}`}
          title={`Ordenar: ${ORDENES[orden]}`}
        >
          <ArrowUpDown className="size-3.5" /> Ordenar
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Ordenar por</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={orden} onValueChange={(v) => setOrden(v as Orden)}>
              {Object.entries(ORDENES).map(([k, v]) => (
                <DropdownMenuRadioItem key={k} value={k} closeOnClick>
                  {v}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      </Encabezado>
      <div className="border-b px-4 pt-2.5 pb-3">
        <div className="mb-2 flex items-center gap-2 text-[11px]">
          <span className="font-medium tracking-wide text-muted-foreground uppercase">Etapas del trámite</span>
          {base.some((s) => !conEtapas(s)) && (
            <button
              onClick={() => setEtapa(etapa === "sin" ? "todas" : "sin")}
              aria-pressed={etapa === "sin"}
              title="Las etapas solo se conocen en los procesos de SAMAI"
              className={`ml-auto rounded-full px-2 py-0.5 font-medium transition-colors ${
                etapa === "sin" ? "bg-slate-600 text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              Sin seguimiento {base.filter((s) => !conEtapas(s)).length}
            </button>
          )}
        </div>
        {/* Embudo del trámite: un paso por fila, con barra proporcional a cuántos memoriales hay en él */}
        <ol className="relative" aria-label="Filtrar por etapa">
          <span className="absolute top-3.5 bottom-3.5 left-[19px] w-px bg-border" aria-hidden />
          {(() => {
            const cuenta = ETAPAS.map((_, i) => base.filter((s) => conEtapas(s) && s.etapa === i).length);
            const max = Math.max(1, ...cuenta);
            return ETAPAS.map((e, i) => {
              const n = cuenta[i];
              const on = etapa === String(i);
              return (
                <li key={e}>
                  <button
                    onClick={() => setEtapa(on ? "todas" : String(i))}
                    aria-pressed={on}
                    aria-label={`Paso ${i + 1}, ${e}: ${n} ${n === 1 ? "memorial" : "memoriales"}`}
                    className={`group relative flex h-7 w-full items-center gap-3 rounded-md pr-2 pl-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      on ? "bg-muted" : "hover:bg-muted/70"
                    }`}
                  >
                    <span
                      className={`relative z-10 flex size-[18px] shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ring-2 ring-background ${
                        n || on ? `${COLOR_ETAPA[i].punto} text-white` : "border bg-background text-muted-foreground"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <span className={`w-[84px] shrink-0 text-[13px] ${on ? "font-semibold text-foreground" : n ? "text-foreground" : "text-muted-foreground"}`}>{e}</span>
                    <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                      <span className={`block h-full rounded-full transition-all ${COLOR_ETAPA[i].punto}`} style={{ width: `${(n / max) * 100}%` }} />
                    </span>
                    <span className={`w-5 shrink-0 text-right text-[13px] tabular-nums ${on ? "font-semibold" : n ? "font-medium" : "text-muted-foreground/70"}`}>{n}</span>
                  </button>
                </li>
              );
            });
          })()}
        </ol>
      </div>
      {items.length === 0 && <Vacio texto="No hay solicitudes con ese filtro." />}
      {items.map((s) => {
        const p = procesoPorId(s.procesoId);
        const d = diasDesde(ultimaFecha(s));
        const c = COLOR_ETAPA[s.etapa];
        if (!conEtapas(s))
          return (
            <Fila
              key={s.id}
              sel={{ tipo: "solicitud", id: s.id }}
              titulo={s.asunto}
              fecha={fechaCorta(primeraFecha(s))}
              linea2={
                <span className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Sin seguimiento de etapas
                  </span>
                  <span className="text-muted-foreground">radicado el {diaMes(primeraFecha(s))} · no es un proceso de SAMAI</span>
                </span>
              }
              linea3={
                <>
                  {p.despacho} · <Radicado r={p.radicado} />
                </>
              }
              linea4={textoDespues(s)}
            />
          );
        return (
          <Fila
            key={s.id}
            sel={{ tipo: "solicitud", id: s.id }}
            titulo={s.asunto}
            fecha={fechaCorta(ultimaFecha(s))}
            linea2={
              <span className="inline-flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${c.chip}`}>
                  <span className={`size-1.5 rounded-full ${c.punto}`} />
                  {ETAPAS[s.etapa]}
                </span>
                <MiniEtapas etapa={s.etapa} />
                {s.etapa < ETAPAS.length - 1 && (
                  <span className="text-muted-foreground">{d === 0 ? "hoy" : d === 1 ? "hace 1 día" : `hace ${d} días`}</span>
                )}
              </span>
            }
            linea3={
              <>
                {p.despacho} · <Radicado r={p.radicado} />
              </>
            }
            linea4={textoDespues(s)}
          />
        );
      })}
    </>
  );
}

function MiniEtapas({ etapa }: { etapa: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {ETAPAS.map((_, i) => (
        <span key={i} className={`h-1 w-3 rounded-full ${i <= etapa ? COLOR_ETAPA[i].punto : "bg-border"}`} />
      ))}
    </span>
  );
}


