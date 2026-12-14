"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CheckCheck, ChevronDown, FileText, RotateCcw, SlidersHorizontal, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GRUPOS_NOVEDAD, ORDEN_GRUPOS, grupoDe, type GrupoNovedad } from "@/lib/grupos-novedad";
import { diasHasta, fechaCorta, nombreFuente, textoAcceso, type Novedad } from "@/lib/data";
import { AccionesNovedad, tituloNovedad } from "./detalle";
import { LineaNotificacion } from "./notificacion";
import { PropuestasAudiencia } from "./propuestas";
import { FiltroDestacados, IndicadorAcceso, useBandeja } from "./estado";
import { coincide } from "./listas";

const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;

type Lectura = "sin_revisar" | "todas";
type Periodo = "hoy" | "7" | "30" | "todo";
type Orden = "recientes" | "antiguas";

const LECTURA: Record<Lectura, string> = { sin_revisar: "Sin revisar", todas: "Todas" };
const PERIODO: Record<Periodo, string> = { hoy: "Hoy", "7": "Últimos 7 días", "30": "Últimos 30 días", todo: "Cualquier fecha" };
const ORDEN: Record<Orden, string> = { recientes: "Más recientes primero", antiguas: "Más antiguas primero" };
/** Nombre en singular del tipo de novedad, para la etiqueta de cada una. */
const TIPO: Record<GrupoNovedad, string> = {
  decisiones: "Decisión del despacho",
  notificaciones: "Notificación",
  audiencias: "Audiencia",
  memoriales: "Memorial",
  tramite: "Trámite de secretaría",
  accesos: "Acceso al expediente",
};

function haceDias(iso: string) {
  const d = -diasHasta(iso);
  return d <= 0 ? "Hoy" : d === 1 ? "Ayer" : `Hace ${d} días`;
}

/**
 * Novedades en línea de tiempo, con un solo filtro pensado para el litigio:
 * qué falta revisar, de cuándo, de qué tipo y de qué proceso.
 */
export function NovedadesVista() {
  const { busqueda, novedades, procesos, procesoPorId, marcarTodas, seleccion, seleccionar, archivar, soloDestacados } = useBandeja();
  const [lectura, setLectura] = useState<Lectura>("sin_revisar");
  const [periodo, setPeriodo] = useState<Periodo>("todo");
  const [grupo, setGrupo] = useState<GrupoNovedad | "todos">("todos");
  const [proceso, setProceso] = useState<string>("todos");
  const [orden, setOrden] = useState<Orden>("recientes");
  const [deshacer, setDeshacer] = useState<Novedad | null>(null);
  const abierta = seleccion?.tipo === "novedad" ? seleccion.id : null;

  const base = novedades.filter(
    (n) => !n.archivada && coincide(procesoPorId(n.procesoId), busqueda, n.tipo) && (!soloDestacados || procesoPorId(n.procesoId).destacado)
  );
  // La que está abierta no desaparece de la lista aunque al abrirla quede revisada.
  const pasa = {
    lectura: (n: Novedad) => lectura === "todas" || !n.leida,
    periodo: (n: Novedad) => periodo === "todo" || -diasHasta(n.fecha) <= (periodo === "hoy" ? 0 : Number(periodo)),
    grupo: (n: Novedad) => grupo === "todos" || grupoDe(n) === grupo,
    proceso: (n: Novedad) => proceso === "todos" || n.procesoId === proceso,
  };
  type Clave = keyof typeof pasa;
  // Cada conteo respeta los demás filtros, menos el suyo.
  const salvo = (k: Clave) => base.filter((n) => (Object.keys(pasa) as Clave[]).every((c) => c === k || pasa[c](n)));
  const items = base
    .filter((n) => (Object.keys(pasa) as Clave[]).every((c) => pasa[c](n)))
    .sort((a, b) => (orden === "recientes" ? 1 : -1) * (+new Date(b.fecha) - +new Date(a.fecha)));
  const sinRevisar = base.filter((n) => !n.leida).length;
  const cambiado = lectura !== "sin_revisar" || periodo !== "todo" || grupo !== "todos" || proceso !== "todos" || orden !== "recientes";
  const conNovedades = procesos.filter((p) => base.some((n) => n.procesoId === p.id));

  useEffect(() => {
    if (!deshacer) return;
    const t = setTimeout(() => setDeshacer(null), 6000);
    return () => clearTimeout(t);
  }, [deshacer]);

  const resumen = [
    LECTURA[lectura],
    periodo !== "todo" && PERIODO[periodo],
    grupo !== "todos" && GRUPOS_NOVEDAD[grupo].nombre,
    proceso !== "todos" && procesoPorId(proceso)?.despacho,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Novedades</h2>
          <p className="text-xs text-muted-foreground">{sinRevisar ? `${sinRevisar} sin revisar` : "Estás al día"}</p>
        </div>
        {sinRevisar > 0 && (
          <Button variant="ghost" size="sm" onClick={marcarTodas}>
            <CheckCheck /> Marcar todo revisado
          </Button>
        )}
      </div>

      {/* Un solo filtro */}
      <div className="flex gap-2 border-b px-3 py-2.5">
        <FiltroDestacados cuantos={procesos.filter((p) => p.destacado).length} />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-background px-3 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-muted/50">
            <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{resumen[0]}</span>
              {resumen.slice(1).map((r) => (
                <span key={String(r)} className="text-muted-foreground"> · {r}</span>
              ))}
            </span>
            <span className="tabular-nums text-xs text-muted-foreground">{items.length}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-(--anchor-width) min-w-72">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Mostrar</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={lectura} onValueChange={(v) => setLectura(v as Lectura)}>
                {(Object.keys(LECTURA) as Lectura[]).map((k) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    {LECTURA[k]}
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{salvo("lectura").filter((n) => k === "todas" || !n.leida).length}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Fecha de la actuación</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={periodo} onValueChange={(v) => setPeriodo(v as Periodo)}>
                {(["hoy", "7", "30", "todo"] as Periodo[]).map((k) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    {PERIODO[k]}
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">
                      {salvo("periodo").filter((n) => k === "todo" || -diasHasta(n.fecha) <= (k === "hoy" ? 0 : Number(k))).length}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <span className="text-muted-foreground">Tipo</span>
                <span className="ml-auto truncate pl-3">{grupo === "todos" ? "Todos" : GRUPOS_NOVEDAD[grupo].nombre}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-72">
                <DropdownMenuRadioGroup value={grupo} onValueChange={(v) => setGrupo(v as GrupoNovedad | "todos")}>
                  <DropdownMenuRadioItem value="todos">
                    Todos los tipos
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{salvo("grupo").length}</span>
                  </DropdownMenuRadioItem>
                  {ORDEN_GRUPOS.map((g) => {
                    const n = salvo("grupo").filter((x) => grupoDe(x) === g).length;
                    return (
                      <DropdownMenuRadioItem key={g} value={g} disabled={!n && grupo !== g} title={GRUPOS_NOVEDAD[g].incluye}>
                        {GRUPOS_NOVEDAD[g].nombre}
                        <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{n}</span>
                      </DropdownMenuRadioItem>
                    );
                  })}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <span className="text-muted-foreground">Proceso</span>
                <span className="ml-auto max-w-40 truncate pl-3">{proceso === "todos" ? "Todos" : procesoPorId(proceso)?.despacho}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-96">
                <DropdownMenuRadioGroup value={proceso} onValueChange={(v) => setProceso(String(v))}>
                  <DropdownMenuRadioItem value="todos">
                    Todos los procesos
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{salvo("proceso").length}</span>
                  </DropdownMenuRadioItem>
                  {conNovedades.map((p) => (
                    <DropdownMenuRadioItem key={p.id} value={p.id} disabled={proceso !== p.id && !salvo("proceso").some((n) => n.procesoId === p.id)}>
                      <span className="min-w-0">
                        <span className="block truncate">{p.despacho}</span>
                        <span className="block font-mono text-[11px] text-muted-foreground">{radCorto(p.radicado)}</span>
                      </span>
                      <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{salvo("proceso").filter((n) => n.procesoId === p.id).length}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Orden</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={orden} onValueChange={(v) => setOrden(v as Orden)}>
                {(Object.keys(ORDEN) as Orden[]).map((k) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    {ORDEN[k]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            {cambiado && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    setLectura("sin_revisar");
                    setPeriodo("todo");
                    setGrupo("todos");
                    setProceso("todos");
                    setOrden("recientes");
                  }}
                >
                  <RotateCcw /> Restablecer
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {items.length === 0 && (
        <p className="px-6 py-16 text-center text-sm text-muted-foreground">
          {lectura === "sin_revisar" && !cambiado && !busqueda && !soloDestacados ? "No tienes novedades sin revisar. Estás al día." : "Ninguna novedad coincide con estos filtros."}
        </p>
      )}

      <ol className="px-4 pt-3 pb-24">
        {items.map((n) => (
          <ItemNovedad
            key={n.id}
            n={n}
            abierta={abierta === n.id}
            onAbrir={() => seleccionar(abierta === n.id ? null : { tipo: "novedad", id: n.id })}
            onListo={() => {
              archivar(n.id, true);
              setDeshacer(n);
            }}
          />
        ))}
      </ol>

      {deshacer && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-foreground px-4 py-2.5 text-sm text-background shadow-lg">
          <span className="max-w-[36ch] truncate">
            Revisada: {tituloNovedad(deshacer, procesoPorId(deshacer.procesoId))}
          </span>
          <button
            className="font-semibold underline-offset-2 hover:underline"
            onClick={() => {
              archivar(deshacer.id, false);
              setDeshacer(null);
            }}
          >
            Deshacer
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Una novedad en la línea de tiempo: cuándo y de dónde, qué pasó, en qué proceso,
 * de qué tipo es y si para leerla hace falta un acceso al expediente que está en riesgo.
 */
function ItemNovedad({ n, abierta, onAbrir, onListo }: { n: Novedad; abierta: boolean; onAbrir: () => void; onListo: () => void }) {
  const p = useBandeja().procesoPorId(n.procesoId);
  const nueva = !n.leida;
  const riesgo = p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer";
  const ref = useRef<HTMLButtonElement>(null);
  // Si se llega desde otra página (Resumen, campana), la novedad abierta se trae a la vista.
  useEffect(() => {
    if (abierta) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [abierta]);
  return (
    <li className="group/item relative pl-6 [&:last-child>span.linea]:hidden">
      <span className="linea absolute top-4 bottom-0 left-[5px] w-0.5 bg-primary/15" aria-hidden />
      <span
        className={`absolute top-3 left-0 size-3 rounded-full ring-4 ring-background ${nueva ? "bg-primary" : "border-2 border-primary/40 bg-background"}`}
        aria-label={nueva ? "Sin revisar" : undefined}
      />
      <div className={`relative mb-2 rounded-lg ${abierta ? "bg-accent" : "hover:bg-muted/50"}`}>
        <button ref={ref} onClick={onAbrir} aria-expanded={abierta} className="block w-full py-2 pr-11 pl-2 text-left">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={nueva ? "font-medium text-foreground" : ""}>{haceDias(n.fecha)}</span>
            {haceDias(n.fecha) !== fechaCorta(n.fecha) && <span>· {fechaCorta(n.fecha)}</span>}
            <span>· {nombreFuente(n.fuente)}</span>
          </span>
          <span className={`mt-0.5 block text-sm leading-snug ${nueva ? "font-semibold" : "font-medium text-foreground/85"}`}>{tituloNovedad(n, p)}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {p.destacado && <Star className="-mt-0.5 mr-1 inline size-3 text-amber-500" fill="currentColor" aria-label="Destacado" />}
            {p.reserva ? "Proceso con reserva" : p.despacho} · <span className="font-mono">{radCorto(p.radicado)}</span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/75">{TIPO[grupoDe(n)]}</span>
            {n.documento && (
              <span className="inline-flex items-center gap-1">
                <FileText className="size-3" /> Con documento
              </span>
            )}
            {riesgo && (
              <IndicadorAcceso estado={p.acceso.estado}>Expediente: {textoAcceso(p).toLowerCase()}</IndicadorAcceso>
            )}
          </span>
        </button>
        {abierta && (
          <div className="flex flex-wrap gap-2 border-t border-primary/10 px-2 pt-2.5 pb-3">
            <AccionesNovedad n={n} />
          </div>
        )}
        {abierta && !p.reserva && (n.estadoNotificacion || n.providencia) && (
          <div className="-mt-1 px-2 pb-3">
            <LineaNotificacion n={n} />
          </div>
        )}
        {/* Audiencia que la IA encontró en este auto: se agrega a la agenda solo si el abogado lo decide. */}
        {abierta && !p.reserva && <PropuestasAudiencia novedadId={n.id} className="-mt-1 px-2 pb-3" />}
        <button
          onClick={onListo}
          title="Listo, ya la revisé: quitar de novedades"
          aria-label={`Marcar como revisada y quitar: ${tituloNovedad(n, p)}`}
          className="absolute top-2 right-1.5 flex size-8 items-center justify-center rounded-full text-muted-foreground/60 transition-colors hover:bg-emerald-100 hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Check className="size-[18px]" />
        </button>
      </div>
    </li>
  );
}
