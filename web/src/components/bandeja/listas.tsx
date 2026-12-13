"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, ChevronDown, Layers, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ETAPAS,
  ORDEN_ACCESO,
  diaMes,
  diasHasta,
  tieneEtapas,
  fechaCorta,
  fechaLarga,
  formatoRadicado,
  hora,
  primeraFecha,
  textoAcceso,
  textoModalidad,
  ultimaFecha,
  type Proceso,
  type Solicitud,
} from "@/lib/data";
import { COLOR_ETAPA } from "@/lib/etapas";
import { CAMPOS_UBICACION, ubicacion, type CampoUbicacion } from "@/lib/ubicacion";
import { Calendario, claveDia } from "./calendario";
import { IndicadorAcceso, useBandeja, type Seleccion } from "./estado";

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
}: {
  sel: Seleccion;
  nueva?: boolean;
  titulo: React.ReactNode;
  fecha?: React.ReactNode;
  linea2: React.ReactNode;
  linea3?: React.ReactNode;
}) {
  const { seleccion, seleccionar } = useBandeja();
  const activa = seleccion?.tipo === sel?.tipo && seleccion?.id === sel?.id;
  return (
    <button
      onClick={() => seleccionar(sel)}
      data-activa={activa || undefined}
      className="group relative flex w-full gap-3 border-b px-4 py-3 text-left transition-colors hover:bg-muted/60 data-activa:bg-accent"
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
        {linea3 && <span className="mt-1 block truncate text-xs text-muted-foreground">{linea3}</span>}
      </span>
    </button>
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

export function ListaExpedientes() {
  const { busqueda, procesos } = useBandeja();
  const [filtro, setFiltro] = useState("todos");
  const [agrupar, setAgrupar] = useState<Agrupar>("circuito");
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  const items = procesos
    .filter((p) => coincide(p, busqueda))
    .filter((p) => filtro === "todos" || p.acceso.estado === filtro)
    .sort(compararAcceso);
  const cuenta = (e: string) => procesos.filter((p) => p.acceso.estado === e).length;

  // Grupos en orden alfabético; dentro de cada grupo, lo más urgente primero. "No aplica" va al final.
  const grupos: [string, Proceso[]][] =
    agrupar === "vencimiento"
      ? [["", items]]
      : [...Map.groupBy(items, (p) => ubicacion(p)[agrupar])].sort(([a], [b]) =>
          a.startsWith("No aplica") !== b.startsWith("No aplica") ? (a.startsWith("No aplica") ? 1 : -1) : a.localeCompare(b, "es"),
        );

  const fila = (p: Proceso) => {
    const u = ubicacion(p);
    return (
      <Fila
        key={p.id}
        sel={{ tipo: "proceso", id: p.id }}
        titulo={p.despacho}
        linea2={
          p.solicitudAcceso ? (
            <span className="text-muted-foreground">Nuevo acceso solicitado · esperando al despacho</span>
          ) : (
            <IndicadorAcceso estado={p.acceso.estado}>{textoAcceso(p)}</IndicadorAcceso>
          )
        }
        linea3={
          <>
            <Radicado r={p.radicado} /> ·{" "}
            {agrupar === "vencimiento" ? (p.reserva ? "Reservado" : p.clase || p.jurisdiccion) : agrupar === "departamento" ? u.municipio : u.departamento}
          </>
        }
      />
    );
  };

  return (
    <>
      <Encabezado titulo="Expedientes" detalle="Enlaces compartidos a tu correo inscrito">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            title={`Organizar por: ${AGRUPAR[agrupar]}`}
          >
            <Layers className="size-3.5" /> {agrupar === "vencimiento" ? "Organizar" : AGRUPAR[agrupar]}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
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
                  <DropdownMenuRadioItem key={k} value={k} closeOnClick>
                    {v}
                    {k !== "vencimiento" && <span className="ml-auto text-xs text-muted-foreground">A–Z</span>}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </Encabezado>
      <div className="flex items-center gap-2 border-b px-4 py-2 text-xs">
        <DropdownMenu>
          <DropdownMenuTrigger className="-ml-1 flex h-7 items-center gap-1.5 rounded-md px-1 font-medium outline-none hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring">
            {filtro !== "todos" && <span className={`size-2 rounded-full ${FILTROS_ACCESO[filtro].punto}`} />}
            {FILTROS_ACCESO[filtro].nombre}
            <span className="tabular-nums text-muted-foreground">{filtro === "todos" ? procesos.length : cuenta(filtro)}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuRadioGroup value={filtro} onValueChange={(v) => setFiltro(String(v))}>
              {Object.entries(FILTROS_ACCESO).map(([k, f]) => (
                <DropdownMenuRadioItem key={k} value={k} closeOnClick>
                  <span className={`size-2 shrink-0 rounded-full ${f.punto}`} />
                  {f.nombre}
                  <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{k === "todos" ? procesos.length : cuenta(k)}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {filtro !== "todos" && (
          <button onClick={() => setFiltro("todos")} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Quitar filtro
          </button>
        )}
      </div>
      {items.length === 0 && <Vacio texto="No hay expedientes en esta vista." />}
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
  const conEtapas = (s: Solicitud) => tieneEtapas(procesoPorId(s.procesoId));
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
      <Encabezado titulo="Solicitudes y memoriales" detalle={`${enTramite} en trámite`}>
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
          <span className="font-medium tracking-wide text-muted-foreground uppercase">Flujo de la solicitud</span>
          <button
            onClick={() => setEtapa("todas")}
            aria-pressed={etapa === "todas"}
            className={`rounded-full px-2 py-0.5 font-medium transition-colors ${
              etapa === "todas" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            Todas {base.length}
          </button>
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
        <ol className="relative grid grid-cols-5" aria-label="Filtrar por etapa">
          {/* Línea que une las etapas */}
          <span className="absolute top-[15px] right-[10%] left-[10%] h-0.5 rounded-full bg-border" aria-hidden />
          {ETAPAS.map((e, i) => {
            const n = base.filter((s) => conEtapas(s) && s.etapa === i).length;
            const on = etapa === String(i);
            const c = COLOR_ETAPA[i];
            return (
              <li key={e} className="relative flex justify-center">
                <button
                  onClick={() => setEtapa(on ? "todas" : String(i))}
                  aria-pressed={on}
                  title={`${e}: ${n} ${n === 1 ? "solicitud" : "solicitudes"}`}
                  className="group flex w-full flex-col items-center gap-1 rounded-md pb-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={`relative flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums ring-4 ring-background transition-all ${
                      on ? `${c.activo} scale-110` : n ? `${c.chip} group-hover:scale-105` : "bg-muted text-muted-foreground/60"
                    }`}
                  >
                    {n}
                  </span>
                  <span className={`text-[11px] leading-tight ${on ? "font-semibold text-foreground" : n ? "text-foreground/80" : "text-muted-foreground/60"}`}>
                    {e}
                  </span>
                </button>
              </li>
            );
          })}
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
                  <span className="text-muted-foreground">{d === 0 ? "se movió hoy" : d === 1 ? "se movió ayer" : `sin movimiento hace ${d} días`}</span>
                )}
              </span>
            }
            linea3={
              <>
                {p.despacho} · <Radicado r={p.radicado} />
              </>
            }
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

export function ListaAgenda() {
  const { busqueda, audiencias, procesoPorId, seleccionar } = useBandeja();
  const [dia, setDia] = useState<string | null>(null);
  const grupos = useMemo(() => {
    const items = audiencias.filter((a) => coincide(procesoPorId(a.procesoId), busqueda, a.tipo))
      .filter((a) => !dia || claveDia(a.fecha) === dia)
      .sort(
      (a, b) => +new Date(a.fecha) - +new Date(b.fecha)
    );
    const m = new Map<string, typeof items>();
    for (const a of items) {
      const k = fechaLarga(a.fecha, false);
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [audiencias, procesoPorId, busqueda, dia]);
  return (
    <>
      <Encabezado titulo="Agenda de audiencias" detalle={`${audiencias.length} programadas`}>
        {dia && (
          <Button variant="ghost" size="sm" onClick={() => setDia(null)}>
            Ver todas
          </Button>
        )}
      </Encabezado>
      <div className="border-b px-4 py-4">
        <Calendario
          audiencias={audiencias}
          seleccionado={dia}
          onSeleccionar={(d) => {
            setDia(d);
            const primera = d && audiencias.filter((a) => claveDia(a.fecha) === d).sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha))[0];
            if (primera) seleccionar({ tipo: "audiencia", id: primera.id });
          }}
        />
      </div>
      {grupos.length === 0 && <Vacio texto="No hay audiencias ese día." />}
      {grupos.map(([dia, items]) => (
        <div key={dia}>
          <div className="sticky top-0 z-10 border-b bg-muted/80 px-4 py-1.5 text-xs font-medium text-muted-foreground first-letter:uppercase backdrop-blur">
            {dia}
          </div>
          {items.map((a) => {
            const p = procesoPorId(a.procesoId);
            return (
              <Fila
                key={a.id}
                sel={{ tipo: "audiencia", id: a.id }}
                titulo={a.tipo}
                fecha={hora(a.fecha)}
                linea2={p.despacho}
                linea3={
                  <>
                    {textoModalidad(a)} · <Radicado r={p.radicado} />
                  </>
                }
              />
            );
          })}
        </div>
      ))}
    </>
  );
}

export function ListaProcesos() {
  const { busqueda, procesos, agregarProceso } = useBandeja();
  const [agregando, setAgregando] = useState(false);
  const [rad, setRad] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const items = procesos
    .filter((p) => coincide(p, busqueda))
    .sort((a, b) => a.despacho.localeCompare(b.despacho, "es"));

  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    const limpio = rad.replace(/\D/g, "");
    if (limpio.length !== 23) return setError("El radicado debe tener 23 dígitos.");
    if (procesos.some((p) => p.radicado === limpio)) return setError("Ese proceso ya está en tu lista.");
    setError("");
    setEnviando(true);
    try {
      await agregarProceso(limpio);
      setRad("");
      setAgregando(false);
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  return (
    <>
      <Encabezado titulo="Procesos" detalle={`${procesos.length} procesos en ${new Set(procesos.map((p) => p.despacho)).size} despachos`}>
        <Button variant="outline" size="sm" onClick={() => setAgregando((v) => !v)}>
          <Plus /> Agregar por radicado
        </Button>
      </Encabezado>
      {agregando && (
        <form onSubmit={agregar} className="space-y-2 border-b bg-muted/40 px-4 py-3">
          <Input
            autoFocus
            inputMode="numeric"
            placeholder="Radicado de 23 dígitos"
            value={rad}
            onChange={(e) => setRad(e.target.value)}
            className="font-mono"
            aria-invalid={!!error}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setAgregando(false)}>Cancelar</Button>
            <Button type="submit" size="sm" disabled={enviando}>{enviando ? "Agregando…" : "Consultar y agregar"}</Button>
          </div>
        </form>
      )}
      {items.map((p) => (
        <Fila
          key={p.id}
          sel={{ tipo: "proceso", id: p.id }}
          titulo={p.despacho}
          linea2={p.reserva ? "Proceso con reserva" : [p.jurisdiccion, p.clase].filter(Boolean).join(" · ")}
          linea3={
            <>
              <Radicado r={p.radicado} /> · {p.jurisdiccion} · {p.fuente}
            </>
          }
        />
      ))}
    </>
  );
}
