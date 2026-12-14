"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpRight, Check, ChevronDown, Circle, Hand, Loader2, Lock, Minus, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { getMetricas, type Metricas } from "@/lib/api";
import {
  ESTADOS_MEDIO,
  HORARIO,
  MEDIOS,
  ORDEN_ACCESO,
  URL_FUENTE,
  cubierto,
  diaMes,
  diasHasta,
  fechaCorta,
  fechaLarga,
  formatoRadicado,
  hora,
  nombreFuente,
  resultadoCobertura,
  textoAcceso,
  type EstadoMedio,
  type Fuente,
  type Medio,
  type Proceso,
} from "@/lib/data";
import { ultimaActuacionDe } from "@/lib/estado-procesal";
import { IndicadorAcceso, useBandeja } from "./estado";
import { TarjetaBuzon } from "./buzon";

const ICONO: Record<EstadoMedio, { icono: React.ElementType; clase: string }> = {
  ok: { icono: Check, clase: "text-emerald-700" },
  fallo: { icono: X, clase: "text-red-700" },
  pend: { icono: Circle, clase: "text-muted-foreground" },
  tuyo: { icono: Hand, clase: "text-amber-700" },
  falta: { icono: Lock, clase: "text-muted-foreground" },
  na: { icono: Minus, clase: "text-border" },
};

function Marca({ estado, conTexto = false }: { estado: EstadoMedio; conTexto?: boolean }) {
  const { icono: I, clase } = ICONO[estado];
  return (
    <span className={`inline-flex items-center gap-1.5 ${clase}`} title={ESTADOS_MEDIO[estado].nombre}>
      <I className="size-4" strokeWidth={estado === "ok" || estado === "fallo" ? 2.5 : 2} />
      {conTexto ? <span className="text-sm">{ESTADOS_MEDIO[estado].nombre}</span> : <span className="sr-only">{ESTADOS_MEDIO[estado].nombre}</span>}
    </span>
  );
}

const cuando = (iso: string) => (fechaCorta(iso).includes(":") ? fechaCorta(iso) : `${fechaCorta(iso)} · ${hora(iso)}`);

const PRINCIPALES: { medio: Medio; fuente: Fuente }[] = [
  { medio: "cpnu", fuente: "CPNU" },
  { medio: "samai", fuente: "SAMAI" },
  { medio: "pub", fuente: "Publicaciones Procesales" },
];

// Un hecho, no un término: cuánto hace que el despacho no registra nada.
const SIN_MOVIMIENTO = 180;

const FILTROS = {
  todos: "Todos",
  no_revisado: "No revisados hoy",
  sin_acceso: "Sin acceso vigente al expediente",
  quieto: "Sin actuaciones en 6 meses",
} as const;
type Filtro = keyof typeof FILTROS;

/**
 * Revisión: lo que un litigante necesita para dar el día por cerrado.
 * ¿Se revisó cada proceso hoy en las fuentes oficiales? ¿Qué fue lo último que pasó? ¿Puedo entrar al expediente?
 */
export function Cobertura() {
  const { procesos, novedades, cobertura, proximaCorrida, corridas, actualizando, ejecutar, irA } = useBandeja();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abierto, setAbierto] = useState<Proceso | null>(null);

  const ultimaRevision = corridas.find((c) => c.estado === "terminada")?.inicio;
  const base = procesos.filter((p) => cobertura[p.id]);
  const revisado = (p: Proceso) => cubierto(cobertura[p.id]);
  const ultima = (p: Proceso) => ultimaActuacionDe(p, novedades);
  const diasQuieto = (p: Proceso) => {
    const u = ultima(p);
    return u ? -diasHasta(u.fecha) : null;
  };
  const sinAcceso = (p: Proceso) => p.acceso.estado === "vencido" || p.acceso.estado === "sin_acceso";
  const quieto = (p: Proceso) => (diasQuieto(p) ?? 0) > SIN_MOVIMIENTO;

  const cumple: Record<Filtro, (p: Proceso) => boolean> = {
    todos: () => true,
    no_revisado: (p) => !revisado(p),
    sin_acceso: sinAcceso,
    quieto,
  };
  const cuenta = (f: Filtro) => base.filter(cumple[f]).length;
  const noRevisados = base.filter((p) => !revisado(p));

  const filas = base
    .filter(cumple[filtro])
    .sort(
      (a, b) =>
        Number(revisado(a)) - Number(revisado(b)) ||
        ORDEN_ACCESO[a.acceso.estado] - ORDEN_ACCESO[b.acceso.estado] ||
        (ultima(b)?.fecha ?? "").localeCompare(ultima(a)?.fecha ?? "")
    );

  return (
    <article className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Seguimiento automático</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Revisión de procesos</h1>
        <Button onClick={ejecutar} disabled={actualizando}>
          {actualizando ? <Loader2 className="animate-spin" /> : <RefreshCw />} {actualizando ? "Revisando…" : "Revisar ahora"}
        </Button>
      </div>

      {/* Veredicto del día */}
      <div className="mt-8 flex flex-wrap items-start justify-between gap-x-8 gap-y-2 border-y py-4 text-sm">
        {noRevisados.length === 0 ? (
          <p className="flex items-center gap-2">
            <Check className="size-4 text-emerald-700" strokeWidth={2.5} />
            Hoy se revisaron tus {base.length} procesos en las fuentes oficiales.
          </p>
        ) : (
          <p className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-700" />
            <span>
              <span className="font-medium text-red-700">
                {noRevisados.length} de {base.length} procesos no se pudieron revisar hoy.
              </span>{" "}
              Consúltalos directamente en la fuente antes de dar el día por cerrado.
            </span>
          </p>
        )}
        <p className="text-muted-foreground">
          {ultimaRevision && <>Última revisión {cuando(ultimaRevision)} · </>}
          Próxima <span className="lowercase">{fechaLarga(proximaCorrida, false).split(",")[0]}</span> {hora(proximaCorrida)}
        </p>
      </div>

      {/* Cifras */}
      <dl className="mt-6 grid grid-cols-2 border-b sm:grid-cols-4">
        {(
          [
            { n: `${base.length - noRevisados.length}/${base.length}`, t: "revisados hoy en fuente oficial", f: "todos" },
            { n: noRevisados.length, t: "no se pudieron revisar: consulta manual", f: "no_revisado" },
            { n: cuenta("sin_acceso"), t: "sin acceso vigente al expediente", f: "sin_acceso" },
            { n: cuenta("quieto"), t: "sin actuaciones en más de 6 meses", f: "quieto" },
          ] as { n: string | number; t: string; f: Filtro }[]
        ).map((c, i) => (
          <button
            key={c.t}
            onClick={() => setFiltro(c.f)}
            className={`px-4 py-4 text-left transition-colors hover:bg-muted/50 ${i % 2 === 1 ? "border-l" : ""} ${i === 2 ? "sm:border-l" : ""} ${i > 1 ? "border-t sm:border-t-0" : ""}`}
          >
            <dd className={`text-2xl font-semibold tabular-nums ${c.f === "no_revisado" && noRevisados.length ? "text-red-700" : ""}`}>{c.n}</dd>
            <dt className="mt-0.5 text-xs text-muted-foreground">{c.t}</dt>
          </button>
        ))}
      </dl>

      {/* Tus procesos */}
      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tus procesos</h2>
          <div className="flex items-center gap-2 text-xs">
            <DropdownMenu>
              <DropdownMenuTrigger className="flex h-7 items-center gap-1.5 rounded-md px-1 font-medium outline-none hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring">
                {FILTROS[filtro]}
                <span className="tabular-nums text-muted-foreground">{cuenta(filtro)}</span>
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuRadioGroup value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
                  {(Object.keys(FILTROS) as Filtro[]).map((f) => (
                    <DropdownMenuRadioItem key={f} value={f} closeOnClick>
                      {FILTROS[f]}
                      <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{cuenta(f)}</span>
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
        </div>

        <div className="relative mt-3 overflow-x-auto border-y">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2.5 pr-4 pl-4 font-medium">Proceso</th>
                <th className="py-2.5 pr-4 font-medium">Última actuación registrada</th>
                <th className="py-2.5 pr-4 font-medium">Revisión de hoy</th>
                <th className="py-2.5 font-medium">Expediente</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p, i) => {
                const u = ultima(p);
                const d = diasQuieto(p);
                const c = cobertura[p.id];
                const ok = PRINCIPALES.filter((x) => c[x.medio].estado === "ok");
                const fallo = PRINCIPALES.filter((x) => c[x.medio].estado === "fallo");
                return (
                  <tr
                    key={p.id}
                    onClick={() => setAbierto(p)}
                    className={`cursor-pointer align-top transition-colors ${
                      // Filas intercaladas: azul marino suave y blanco. El texto conserva sus colores normales.
                      i % 2 === 0 ? "bg-primary/10 hover:bg-primary/15" : "bg-card hover:bg-muted/60"
                    }`}
                  >
                    <td className="max-w-[280px] py-3 pr-4 pl-4">
                      <p className="truncate">{p.despacho}</p>
                      <p className="font-mono text-xs text-muted-foreground">{formatoRadicado(p.radicado)}</p>
                    </td>
                    <td className="max-w-[260px] py-3 pr-4">
                      {u ? (
                        <>
                          <p className="truncate">{u.titulo}</p>
                          <p className={`text-xs tabular-nums ${d !== null && d > SIN_MOVIMIENTO ? "text-amber-800" : "text-muted-foreground"}`}>
                            {fechaCorta(u.fecha)} · {d === 0 ? "hoy" : d === 1 ? "hace 1 día" : `hace ${d} días`}
                          </p>
                        </>
                      ) : (
                        <p className="text-muted-foreground">Ninguna fuente pública registra actuaciones</p>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {revisado(p) ? (
                        <p className="flex items-center gap-1.5">
                          <Check className="size-3.5 text-emerald-700" strokeWidth={2.5} />
                          {ok.map((x) => nombreFuente(x.fuente)).join(" · ")}
                        </p>
                      ) : resultadoCobertura(c) === "Revisando" ? (
                        <p className="flex items-center gap-1.5 text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" /> Revisando…
                        </p>
                      ) : (
                        <>
                          <p className="font-medium text-red-700">{fallo.length ? "No se pudo revisar" : "Ninguna fuente pública lo tiene"}</p>
                          {(fallo.length ? fallo : PRINCIPALES.filter((x) => c[x.medio].estado !== "na").slice(0, 1)).map((x) => (
                            <a
                              key={x.medio}
                              href={URL_FUENTE[x.fuente]}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="mt-0.5 inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline"
                            >
                              Consultar en {nombreFuente(x.fuente)} <ArrowUpRight className="size-3" />
                            </a>
                          ))}
                        </>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <IndicadorAcceso estado={p.acceso.estado}>{textoAcceso(p)}</IndicadorAcceso>
                    </td>
                  </tr>
                );
              })}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-muted-foreground">
                    Ningún proceso en esta categoría.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-3xl text-xs leading-relaxed text-muted-foreground">
          Se revisa de lunes a viernes, hora de Bogotá: {HORARIO.map((h) => `${h.hora} (${h.modo.toLowerCase()})`).join(", ")}. Fuentes:
          CPNU, SAMAI y Publicaciones Procesales, con consultas programadas y no masivas. TYBA y Justicia XXI no se consultan. Los días sin
          actuaciones son un dato, no un cómputo de términos.
        </p>
      </section>

      <FuentesYDespachos recargar={actualizando ? null : (ultimaRevision ?? "")} />

      <TarjetaBuzon />

      <Sheet open={!!abierto} onOpenChange={(o) => !o && setAbierto(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          {abierto && (
            <DetalleCobertura
              p={abierto}
              verProceso={() => {
                const id = abierto.id;
                setAbierto(null);
                irA("procesos", { tipo: "proceso", id });
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </article>
  );
}

function DetalleCobertura({ p, verProceso }: { p: Proceso; verProceso: () => void }) {
  const c = useBandeja().cobertura[p.id];
  const resultado = resultadoCobertura(c);
  return (
    <>
      <SheetHeader className="border-b px-6 pt-6 pb-4">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Revisión de hoy</p>
        <SheetTitle className="text-lg font-semibold">{p.despacho}</SheetTitle>
        <SheetDescription className="font-mono text-xs">{formatoRadicado(p.radicado)}</SheetDescription>
        <p className={`text-sm ${resultado === "Cubierto" ? "text-emerald-700" : resultado === "Hoy no se revisó" ? "font-medium text-red-700" : "text-muted-foreground"}`}>
          {resultado === "Cubierto" ? "Revisado hoy en al menos una fuente oficial" : resultado}
        </p>
        <Button variant="outline" size="sm" className="mt-2 w-fit" onClick={verProceso}>
          Ver proceso y acceso al expediente
        </Button>
      </SheetHeader>

      <div className="space-y-8 px-6 pb-8">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Fuentes consultadas</h3>
          <ul className="mt-2 divide-y border-y">
            {MEDIOS.filter((m) => c[m.id].estado !== "na").map((m) => {
              const r = c[m.id as Medio];
              return (
                <li key={m.id} className={`py-3 ${r.estado === "na" ? "opacity-60" : ""}`}>
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-sm font-medium">{m.nombre}</p>
                    <Marca estado={r.estado} conTexto />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{m.como}</p>
                  {r.filas && <p className="mt-1.5 font-mono text-xs">{r.filas}</p>}
                  {r.nota && <p className="mt-1.5 text-sm">{r.nota}</p>}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            No aplican a este proceso o no se consultan: {MEDIOS.filter((m) => c[m.id].estado === "na").map((m) => m.nombre).join(", ") || "—"}. La app no entra al expediente del SGDE: solo organiza el enlace que llega a tu correo.
          </p>
        </section>
      </div>
    </>
  );
}

const segundos = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace(".", ",")} h`);
const dias = (n: number) => `${String(n).replace(".", ",")} ${n === 1 ? "día" : "días"}`;
const DESPACHOS_VISIBLES = 5;

/**
 * Fuentes y despachos: cómo respondió cada fuente, cuántas actuaciones hubo por día y cuánto tarda cada despacho
 * en fijar en estado sus decisiones. Informativo, con lo que la app ha visto de tus procesos (idea tomada de VIGILO, MIT).
 * Se vuelve a pedir al terminar cada revisión.
 */
function FuentesYDespachos({ recargar }: { recargar: string | null }) {
  const [m, setM] = useState<Metricas | null>(null);
  const [error, setError] = useState(false);
  const [todos, setTodos] = useState(false);

  useEffect(() => {
    // Mientras corre una revisión se deja lo anterior: al terminar, se vuelve a pedir.
    if (recargar === null) return;
    let vigente = true;
    getMetricas()
      .then((r) => {
        if (!vigente) return;
        setM(r);
        setError(false);
      })
      .catch(() => vigente && setError(true));
    return () => {
      vigente = false;
    };
  }, [recargar]);

  const titulo = (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 id="fuentes-despachos" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Fuentes y despachos
      </h2>
      <span className="text-xs text-muted-foreground">Informativo · no es una medición oficial</span>
    </div>
  );

  if (!m)
    return (
      <section className="mt-10" aria-labelledby="fuentes-despachos">
        {titulo}
        <p className="mt-3 border-y py-4 text-sm text-muted-foreground">
          {error ? "Estas cifras no se pudieron cargar. Lo demás de la revisión no depende de ellas." : "Cargando cifras…"}
        </p>
      </section>
    );

  const totalDias = m.actuacionesPorDia.reduce((a, d) => a + d.total, 0);
  const maximo = Math.max(1, ...m.actuacionesPorDia.map((d) => d.total));
  const etiqueta = (fecha: string) => diaMes(`${fecha}T12:00:00-05:00`);
  const despachos = todos ? m.despachos : m.despachos.slice(0, DESPACHOS_VISIBLES);

  return (
    <section className="mt-10" aria-labelledby="fuentes-despachos">
      {titulo}
      <div className="mt-3 grid grid-cols-1 border-y md:grid-cols-3">
        {/* Fuentes */}
        <div className="min-w-0 py-4 md:pr-6">
          <h3 className="text-sm font-medium">Cómo respondieron las fuentes</h3>
          <ul className="mt-2 divide-y">
            {m.fuentes.map((f) => {
              const v7 = f.ultimos7;
              const v30 = f.ultimos30;
              return (
                <li key={f.fuente} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm">{f.nombre}</p>
                    <p className={`text-sm font-semibold tabular-nums ${v7.porcentaje !== null && v7.porcentaje < 80 ? "text-amber-800" : ""}`}>
                      {v7.porcentaje === null ? "—" : `${v7.porcentaje} %`}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {v7.consultas ? `Respondió ${v7.respondieron} de ${v7.consultas} consultas en 7 días` : "Sin consultas en 7 días"}
                    {v30.consultas > v7.consultas && ` · ${v30.porcentaje} % en 30 días (${v30.consultas})`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {f.segundosPorRevision
                      ? `Tarda ${segundos(f.segundosPorRevision.mediana)} por revisión (mediana de ${f.segundosPorRevision.muestras})`
                      : "Tiempo de respuesta aún sin registrar"}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Actuaciones por día */}
        <div className="min-w-0 border-t py-4 md:border-t-0 md:border-l md:px-6">
          <h3 className="text-sm font-medium">Actuaciones por día</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {totalDias} en los últimos {m.actuacionesPorDia.length} días, por fecha oficial (CPNU, SAMAI y Consejo de Estado)
          </p>
          <div
            role="img"
            aria-label={`Actuaciones registradas por día: ${m.actuacionesPorDia.map((d) => `${etiqueta(d.fecha)}, ${d.total}`).join("; ")}.`}
            className="mt-4 flex h-24 items-end gap-1"
          >
            {m.actuacionesPorDia.map((d) => (
              <div
                key={d.fecha}
                title={`${etiqueta(d.fecha)}: ${d.total} ${d.total === 1 ? "actuación" : "actuaciones"}`}
                className={`flex-1 rounded-t-sm ${d.total ? "bg-primary/70" : "bg-border"}`}
                style={{ height: d.total ? `${Math.max(6, (d.total / maximo) * 100)}%` : "2px" }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground tabular-nums" aria-hidden>
            <span>{etiqueta(m.actuacionesPorDia[0]?.fecha ?? "")}</span>
            <span>máx. {maximo}</span>
            <span>{etiqueta(m.actuacionesPorDia.at(-1)?.fecha ?? "")}</span>
          </div>
        </div>

        {/* Despachos */}
        <div className="min-w-0 border-t py-4 md:border-t-0 md:border-l md:pl-6">
          <h3 className="text-sm font-medium">Días hasta fijar la decisión en estado</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Mediana por despacho, en días calendario, con lo registrado en tus procesos</p>
          {m.despachos.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aún no hay datos: ninguno de tus procesos tiene un auto o sentencia con su fijación en estado registrada.
            </p>
          ) : (
            <ul className="mt-2 divide-y">
              {despachos.map((d) => (
                <li key={d.codigo ?? d.despacho} className="py-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-sm" title={d.despacho}>
                      {d.despacho}
                    </p>
                    <p className="shrink-0 text-sm font-semibold tabular-nums">{dias(d.medianaDias)}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {d.pares} {d.pares === 1 ? "decisión" : "decisiones"}
                    {d.minDias !== d.maxDias && ` · de ${d.minDias} a ${dias(d.maxDias)}`}
                    {d.pocosDatos && " · pocos datos"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {m.despachos.length > DESPACHOS_VISIBLES && (
            <button
              onClick={() => setTodos(!todos)}
              className="mt-1 text-xs text-primary underline-offset-2 hover:underline"
            >
              {todos ? "Ver menos" : `Ver los ${m.despachos.length} despachos`}
            </button>
          )}
          {m.despachosSinDatos > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {m.despachosSinDatos} {m.despachosSinDatos === 1 ? "despacho" : "despachos"} sin datos para calcularlo.
            </p>
          )}
        </div>
      </div>
      <p className="mt-4 max-w-3xl text-xs leading-relaxed text-muted-foreground">
        {m.aviso} Con menos de {m.muestraMinima} decisiones la mediana dice poco. Los días hasta el estado van de la fecha del auto o
        sentencia al inicio de términos que el despacho registró en su fijación en estado; no es un cómputo de términos ni un pronóstico.
        Los procesos con reserva no se incluyen en ese cálculo.
      </p>
    </section>
  );
}
