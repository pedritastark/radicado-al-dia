"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp, Bot, Landmark, Lock, User } from "lucide-react";
import { ETAPAS, MEDIOS, ahora, diaMes, fechaLarga, hora, nombreCorto, textoModalidad, solicitudConEtapas, NOMBRE_SISTEMA, sistemaExpediente, type Proceso } from "@/lib/data";
import { useBandeja, type Seleccion } from "./estado";

type Actor = "despacho" | "tu" | "sistema";

interface Evento {
  clave: string;
  fecha: string;
  actor: Actor;
  quien: string;
  texto: string;
  fuente?: string;
  futuro?: boolean;
  /** Las fuentes solo dan la fecha de las actuaciones, no la hora. */
  soloFecha?: boolean;
  ir?: Seleccion;
}

const ACTOR: Record<Actor, { nombre: string; icono: React.ElementType; punto: string }> = {
  despacho: { nombre: "Despacho", icono: Landmark, punto: "bg-primary" },
  tu: { nombre: "Tus gestiones", icono: User, punto: "bg-emerald-500" },
  sistema: { nombre: "Sistema", icono: Bot, punto: "bg-slate-400" },
};

/** Sello corto encadenado (cada entrada depende de la anterior), para mostrar que el registro no se reescribe. */
function sellar(eventos: Evento[]) {
  let previo = 5381;
  const sellos = new Map<string, string>();
  for (const e of [...eventos].sort((a, b) => +new Date(a.fecha) - +new Date(b.fecha))) {
    const texto = `${previo}|${e.fecha}|${e.quien}|${e.texto}`;
    let h = previo;
    for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
    previo = h;
    sellos.set(e.clave, h.toString(16).padStart(8, "0").slice(0, 7));
  }
  return sellos;
}

/**
 * Historial del proceso en orden cronológico: lo que hizo el despacho, lo que hiciste tú
 * y lo que registró el sistema. Es de solo adición: ninguna entrada se edita ni se borra.
 */
export function LineaDeTiempo({ proceso: p }: { proceso: Proceso }) {
  const { usuario, novedades, solicitudes, audiencias, tareas, cobertura, ultimaSincronizacion, seleccionar, irA } = useBandeja();
  const [filtro, setFiltro] = useState<Actor | "todo">("todo");
  const [recientes, setRecientes] = useState(true);

  const eventos = useMemo<Evento[]>(() => {
    const ev: Evento[] = [];
    const yo = nombreCorto(usuario);

    if (p.acceso.compartido)
      ev.push({ clave: "compartido", fecha: p.acceso.compartido, actor: "despacho", quien: p.despacho, texto: `Compartió el expediente digital (${NOMBRE_SISTEMA[sistemaExpediente(p)]}) a tu correo inscrito${p.acceso.vence ? `, con acceso hasta el ${diaMes(p.acceso.vence)}` : ", sin fecha de vencimiento"}`, fuente: "Correo inscrito" });
    if (p.acceso.estado === "vencido" && p.acceso.vence)
      ev.push({ clave: "vencio", fecha: p.acceso.vence, actor: "sistema", quien: "LitiGO", texto: "El enlace del expediente venció" });

    for (const n of novedades.filter((x) => x.procesoId === p.id))
      ev.push({ clave: `n-${n.id}`, fecha: n.fecha, actor: "despacho", quien: p.despacho, texto: `${n.tipo}${n.documento ? " · tiene documento" : ""}`, soloFecha: true, fuente: [n.fuente, ...(n.tambienEn ?? [])].join(" y "), ir: { tipo: "novedad", id: n.id } });

    for (const s of solicitudes.filter((x) => x.procesoId === p.id)) {
      const base = { soloFecha: true, fuente: s.canal, ir: { tipo: "solicitud" as const, id: s.id } };
      s.historial.forEach((f, i) => {
        // Fuera de SAMAI solo sabemos que se radicó: no hay etapas. Y una etapa puede no tener fecha.
        if (!f || (i > 0 && !solicitudConEtapas(s, p))) return;
        // Un memorial del proceso puede ser de cualquiera de las partes: solo es tuyo si el acuse llegó a tu correo.
        if (i === 0 && (s.canal === "Correo inscrito" || s.canal === "Registrada por ti")) ev.push({ ...base, clave: `s-${s.id}-0`, fecha: f, actor: "tu", quien: yo, texto: `Radicó: ${s.asunto}` });
        else ev.push({ ...base, clave: `s-${s.id}-${i}`, fecha: f, actor: "despacho", quien: p.despacho, texto: `${s.asunto}: ${ETAPAS[i].toLowerCase()}` });
      });
    }

    for (const a of audiencias.filter((x) => x.procesoId === p.id))
      ev.push({ clave: `au-${a.id}`, fecha: a.fecha, actor: "despacho", quien: p.despacho, texto: `${a.tipo} · ${textoModalidad(a).toLowerCase()}`, fuente: a.fuente, futuro: +new Date(a.fecha) > +ahora(), ir: { tipo: "audiencia", id: a.id } });

    // Tareas: cuándo se crearon y cuándo se cumplieron o descartaron (las ediciones no van a la línea de tiempo).
    for (const t of tareas.filter((x) => x.procesoId === p.id))
      t.historial.forEach((h, i) => {
        if (h.estado === "editada" || h.estado === "en_curso") return;
        const verbo = h.estado === "pendiente" ? (i === 0 ? "Creó la tarea" : "Reabrió la tarea") : h.estado === "cumplida" ? "Completó la tarea" : "Descartó la tarea";
        ev.push({ clave: `t-${t.id}-${i}`, fecha: h.fecha, actor: "tu", quien: yo, texto: `${verbo}: ${t.titulo}`, ...(i === 0 && (t.estado === "pendiente" || t.estado === "en_curso") && { ir: { tipo: "tarea" as const, id: t.id } }) });
      });

    if (p.solicitudAcceso) ev.push({ clave: "sol-acceso", fecha: p.solicitudAcceso, actor: "tu", quien: yo, texto: "Marcó que pidió un nuevo acceso al expediente" });

    const c = cobertura[p.id];
    const revisadas = c ? MEDIOS.filter((m) => c[m.id].estado === "ok").map((m) => m.nombre) : [];
    if (ultimaSincronizacion && revisadas.length)
      ev.push({ clave: "revision", fecha: ultimaSincronizacion, actor: "sistema", quien: "LitiGO", texto: `Revisó el proceso en ${revisadas.join(" y ")}` });

    return ev;
  }, [p, usuario, novedades, solicitudes, audiencias, tareas, cobertura, ultimaSincronizacion]);

  const sellos = useMemo(() => sellar(eventos), [eventos]);
  const visibles = eventos
    .filter((e) => filtro === "todo" || e.actor === filtro)
    .sort((a, b) => (recientes ? +new Date(b.fecha) - +new Date(a.fecha) : +new Date(a.fecha) - +new Date(b.fecha)));
  const cuenta = (a: Actor) => eventos.filter((e) => e.actor === a).length;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Historial del proceso</h2>
        <button onClick={() => setRecientes((r) => !r)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
          <ArrowDownUp className="size-3.5" /> {recientes ? "Más reciente primero" : "Más antiguo primero"}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por quién">
        {(["todo", "despacho", "tu", "sistema"] as const).map((a) => {
          const on = filtro === a;
          return (
            <button
              key={a}
              onClick={() => setFiltro(a)}
              aria-pressed={on}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
            >
              {a !== "todo" && <span className={`size-1.5 rounded-full ${on ? "bg-primary-foreground" : ACTOR[a].punto}`} />}
              {a === "todo" ? `Todo ${eventos.length}` : `${ACTOR[a].nombre} ${cuenta(a)}`}
            </button>
          );
        })}
      </div>

      <ol className="relative mt-4">
        <span className="absolute top-2 bottom-2 left-[7px] w-px bg-border" aria-hidden />
        {visibles.map((e) => {
          const A = ACTOR[e.actor];
          const contenido = (
            <>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-xs font-medium text-foreground">{e.quien}</span>
                {e.futuro && <span className="rounded-full bg-violet-100 px-1.5 text-[11px] font-medium text-violet-800">Programada</span>}
              </span>
              <span className="mt-0.5 block text-sm">{e.texto}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span className="first-letter:uppercase">{fechaLarga(e.fecha, false)}{e.soloFecha ? "" : `, ${hora(e.fecha)}`}</span>
                {e.fuente && <span>· {e.fuente}</span>}
                <span className="font-mono text-[10px] text-muted-foreground/70" title="Sello de la entrada, encadenado con la anterior">
                  · #{sellos.get(e.clave)}
                </span>
              </span>
            </>
          );
          return (
            <li key={e.clave} className="relative flex gap-3 pb-4 last:pb-0">
              <span className={`relative z-10 mt-1 flex size-[15px] shrink-0 items-center justify-center rounded-full ring-4 ring-background ${A.punto}`}>
                <A.icono className="size-2.5 text-white" strokeWidth={2.5} />
              </span>
              {e.ir ? (
                <button onClick={() => (e.ir!.tipo === "tarea" ? irA("tareas", e.ir) : e.ir!.tipo === "audiencia" ? irA("agenda", e.ir) : seleccionar(e.ir!))} className="group min-w-0 flex-1 text-left">
                  <span className="contents [&>span:nth-child(2)]:group-hover:text-primary">{contenido}</span>
                </button>
              ) : (
                <div className="min-w-0 flex-1">{contenido}</div>
              )}
            </li>
          );
        })}
      </ol>

      <p className="mt-4 flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
        <Lock className="mt-px size-3.5 shrink-0" />
        Registro de solo adición: ninguna entrada se edita ni se borra. Cada una lleva un sello que depende de la anterior, así cualquier cambio se nota.
      </p>
    </section>
  );
}
