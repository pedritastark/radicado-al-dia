"use client";

import { useState } from "react";
import { Check, Circle, Hand, Loader2, Lock, Minus, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ESTADOS_MEDIO,
  HORARIO,
  MEDIOS,
  cubierto,
  fechaCorta,
  fechaLarga,
  formatoRadicado,
  hora,
  resultadoCobertura,
  type Cobertura as Cuadro,
  type EstadoMedio,
  type Medio,
  type Proceso,
} from "@/lib/data";
import { useBandeja } from "./estado";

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

const tieneEstado = (c: Cuadro[string], e: EstadoMedio) => Object.values(c).some((r) => r.estado === e);

const cuando = (iso: string) => (fechaCorta(iso).includes(":") ? fechaCorta(iso) : `${fechaCorta(iso)} · ${hora(iso)}`);

export function Cobertura() {
  const { procesos, cobertura, corridas, proximaCorrida, actualizando, ejecutar, irA } = useBandeja();
  const [filtro, setFiltro] = useState("todos");
  const [abierto, setAbierto] = useState<Proceso | null>(null);

  const ok = (p: Proceso) => cubierto(cobertura[p.id]);
  const tiene = (p: Proceso, e: EstadoMedio) => tieneEstado(cobertura[p.id], e);
  const base = procesos.filter((p) => cobertura[p.id]);
  const revisados = base.filter(ok);
  const conFallo = base.filter((p) => tiene(p, "fallo"));
  const tuyos = base.filter((p) => tiene(p, "tuyo"));
  const sinCubrir = base.filter((p) => !ok(p));
  const ultima = corridas.find((c) => c.estado !== "corriendo");

  const filas = base
    .filter((p) =>
      filtro === "fallo" ? tiene(p, "fallo") : filtro === "tuyo" ? tiene(p, "tuyo") : filtro === "sin" ? !ok(p) : true
    )
    .sort((a, b) => Number(ok(a)) - Number(ok(b)) || a.despacho.localeCompare(b.despacho, "es"));

  const aviso = [
    { titulo: "Quedó revisado", texto: `${revisados.length} de ${base.length} procesos, en al menos una fuente principal.` , lista: [] as Proceso[] },
    { titulo: "No se pudo revisar", texto: conFallo.length ? "Entran al reintento automático:" : "Todas las fuentes respondieron.", lista: conFallo },
    { titulo: "Depende de ti", texto: tuyos.length ? "Necesitan algo de tu parte:" : "Nada pendiente de tu parte.", lista: tuyos },
  ];

  return (
    <article className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-10">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Seguimiento automatizado</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Cobertura de la revisión</h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
            Qué fuente alcanzó a revisar cada proceso. Si una fuente no respondió, se marca como fallo y se
            reintenta. Nunca se muestra “sin novedades” cuando no se revisó.
          </p>
        </div>
        <Button onClick={ejecutar} disabled={actualizando}>
          {actualizando ? <Loader2 className="animate-spin" /> : <Play />} {actualizando ? "Ejecutando…" : "Ejecutar ahora"}
        </Button>
      </div>

      {/* Estado de la corrida */}
      <div className="mt-8 grid gap-x-8 gap-y-2 border-y py-4 text-sm sm:grid-cols-2">
        <p>
          <span className="text-muted-foreground">Última corrida · </span>
          {ultima ? `${cuando(ultima.inicio)} · ${ultima.modo} · ${ultima.estado === "fallida" ? "No terminó" : ultima.duracion}` : "Aún no hay ninguna"}
        </p>
        <p className="sm:text-right">
          <span className="text-muted-foreground">Próxima · </span>
          <span className="first-letter:uppercase">{fechaLarga(proximaCorrida, false).split(",")[0]}</span> {hora(proximaCorrida)}
        </p>
      </div>

      {/* Cifras */}
      <dl className="mt-6 grid grid-cols-2 border-b sm:grid-cols-4">
        {[
          { n: `${revisados.length}/${base.length}`, t: "procesos revisados hoy" },
          { n: conFallo.length, t: "con fallo, en reintento" },
          { n: tuyos.length, t: "requieren tu acción" },
          { n: sinCubrir.length, t: "sin cubrir por ninguna fuente" },
        ].map((c, i) => (
          <div key={c.t} className={`px-4 py-4 ${i % 2 === 1 ? "border-l" : ""} ${i === 2 ? "sm:border-l" : ""} ${i > 1 ? "border-t sm:border-t-0" : ""}`}>
            <dd className="text-2xl font-semibold tabular-nums">{c.n}</dd>
            <dt className="mt-0.5 text-xs text-muted-foreground">{c.t}</dt>
          </div>
        ))}
      </dl>

      {/* Aviso final de la corrida */}
      <section className="mt-10">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Aviso de la última corrida</h2>
        <div className="mt-3 grid gap-6 sm:grid-cols-3">
          {aviso.map((a) => (
            <div key={a.titulo} className="text-sm">
              <p className="font-medium">{a.titulo}</p>
              <p className="mt-1 text-muted-foreground">{a.texto}</p>
              {a.lista.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {a.lista.map((p) => (
                    <li key={p.id}>
                      <button className="text-left hover:text-primary hover:underline underline-offset-4" onClick={() => setAbierto(p)}>
                        {p.despacho}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Cuadro de cobertura */}
      <section className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cuadro de cobertura</h2>
          <Tabs value={filtro} onValueChange={(v) => setFiltro(String(v))}>
            <TabsList variant="line" className="h-8 gap-4 p-0">
              <TabsTrigger value="todos" className="flex-none px-0">Todos</TabsTrigger>
              <TabsTrigger value="fallo" className="flex-none px-0">Con fallo {conFallo.length}</TabsTrigger>
              <TabsTrigger value="tuyo" className="flex-none px-0">Tu acción {tuyos.length}</TabsTrigger>
              <TabsTrigger value="sin" className="flex-none px-0">Sin cubrir {sinCubrir.length}</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="relative mt-3 overflow-x-auto border-y">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2.5 pr-4 font-medium">Proceso</th>
                {MEDIOS.map((m) => (
                  <th key={m.id} className="px-2 py-2.5 text-center font-medium" title={m.como}>
                    {m.corto}
                  </th>
                ))}
                <th className="py-2.5 pl-4 text-right font-medium">Resultado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filas.map((p) => {
                const resultado = resultadoCobertura(cobertura[p.id]);
                return (
                  <tr key={p.id} onClick={() => setAbierto(p)} className="cursor-pointer transition-colors hover:bg-muted/60">
                    <td className="max-w-[300px] py-2.5 pr-4">
                      <p className="truncate">{p.despacho}</p>
                      <p className="font-mono text-xs text-muted-foreground">{formatoRadicado(p.radicado)}</p>
                    </td>
                    {MEDIOS.map((m) => (
                      <td key={m.id} className="px-2 py-2.5 text-center">
                        <Marca estado={cobertura[p.id][m.id].estado} />
                      </td>
                    ))}
                    <td className={`py-2.5 pl-4 text-right text-xs ${resultado === "Hoy no se revisó" ? "font-medium text-red-700" : "text-muted-foreground"}`}>
                      {resultado}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {(Object.keys(ESTADOS_MEDIO) as EstadoMedio[]).map((e) => (
            <li key={e} className="flex items-center gap-1.5">
              <Marca estado={e} /> {ESTADOS_MEDIO[e].nombre}
            </li>
          ))}
        </ul>
      </section>

      {/* Corridas */}
      <section className="mt-12 grid gap-10 lg:grid-cols-[1fr_280px]">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Corridas recientes</h2>
          <div className="relative mt-3 overflow-x-auto border-y">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2.5 pr-4 font-medium">Inicio</th>
                  <th className="py-2.5 pr-4 font-medium">Modo</th>
                  <th className="py-2.5 pr-4 font-medium">Duración</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Revisados</th>
                  <th className="py-2.5 pr-4 text-right font-medium">Fallos</th>
                  <th className="py-2.5 font-medium">Lanzada por</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {corridas.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 tabular-nums">{cuando(c.inicio)}</td>
                    <td className="py-2.5 pr-4">{c.modo}</td>
                    <td className="py-2.5 pr-4 tabular-nums text-muted-foreground">{c.estado === "corriendo" ? "En curso" : c.estado === "fallida" ? "No terminó" : c.duracion}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{c.estado === "terminada" ? `${c.revisados}/${c.total}` : "—"}</td>
                    <td className={`py-2.5 pr-4 text-right tabular-nums ${c.fallos ? "text-red-700" : "text-muted-foreground"}`}>{c.fallos}</td>
                    <td className="py-2.5 text-muted-foreground">{c.quien}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="text-sm">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Horario programado</h2>
          <p className="mt-3 text-muted-foreground">Lunes a viernes, hora de Bogotá.</p>
          <ul className="mt-2 divide-y border-y">
            {HORARIO.map((h) => (
              <li key={h.hora} className="flex justify-between gap-4 py-2.5">
                <span className="tabular-nums">{h.hora}</span>
                <span className="text-muted-foreground">{h.modo}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Consultas programadas, no masivas: pausas entre peticiones y pocos reintentos cuando una fuente no responde. TYBA y Justicia XXI
            no se consultan.
          </p>
        </div>
      </section>

      <Sheet open={!!abierto} onOpenChange={(o) => !o && setAbierto(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          {abierto && (
            <DetalleCobertura
              p={abierto}
              verProceso={() => {
                const id = abierto.id;
                setAbierto(null);
                irA("expedientes", { tipo: "proceso", id });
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
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Cobertura de hoy</p>
        <SheetTitle className="text-lg font-semibold">{p.despacho}</SheetTitle>
        <SheetDescription className="font-mono text-xs">{formatoRadicado(p.radicado)}</SheetDescription>
        <p className={`text-sm ${resultado === "Cubierto" ? "text-emerald-700" : resultado === "Hoy no se revisó" ? "font-medium text-red-700" : "text-muted-foreground"}`}>
          {resultado === "Cubierto" ? "Cubierto por al menos una fuente principal" : resultado}
        </p>
        <Button variant="outline" size="sm" className="mt-2 w-fit" onClick={verProceso}>
          Ver proceso y acceso al expediente
        </Button>
      </SheetHeader>

      <div className="space-y-8 px-6 pb-8">
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Resultado por fuente</h3>
          <ul className="mt-2 divide-y border-y">
            {MEDIOS.map((m) => {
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
        </section>
      </div>
    </>
  );
}
