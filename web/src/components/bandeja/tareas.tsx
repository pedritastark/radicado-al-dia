"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Check, ChevronDown, Loader2, Play, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { diaMes, diasHasta, fechaLarga, formatoRadicado, type EstadoTarea, type Novedad, type Proceso, type Tarea, type TipoTarea } from "@/lib/data";
import { COLOR_ESTADO, ESTADOS_PROCESALES, clasificar, esEspera, respuestaPara } from "@/lib/estado-procesal";
import { FiltroDestacados, useBandeja } from "./estado";
import { Pill, tonoUrgencia } from "./pill";

const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;
export const nombreProceso = (p: Proceso) => `${p.reserva ? "Proceso reservado" : p.clase || p.jurisdiccion} ${radCorto(p.radicado)}`;

/** "YYYY-MM-DD" a un instante del mediodía en Bogotá, para usar los mismos cálculos de días que el resto de la app. */
export const mediodia = (dia: string) => `${dia}T12:00:00-05:00`;
const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const masDias = (n: number) => {
  const d = new Date(mediodia(hoyISO()));
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
};

export const abierta = (t: Tarea) => t.estado === "pendiente" || t.estado === "en_curso";

/** Texto corto de la fecha que el abogado le puso a la tarea. */
export function textoVence(vence: string) {
  const d = diasHasta(mediodia(vence));
  if (d < -1) return `Venció hace ${-d} días`;
  if (d === -1) return "Venció ayer";
  if (d === 0) return "Para hoy";
  if (d === 1) return "Para mañana";
  return `Para el ${diaMes(mediodia(vence))}`;
}

export const ACCION_TAREA: Record<EstadoTarea | "editada", string> = {
  pendiente: "Creada",
  en_curso: "En curso",
  cumplida: "Completada",
  descartada: "Descartada",
  editada: "Editada",
};

const GRUPOS: { clave: string; nombre: string; es: (t: Tarea) => boolean }[] = [
  { clave: "vencidas", nombre: "Vencidas", es: (t) => !!t.vence && diasHasta(mediodia(t.vence)) < 0 },
  { clave: "hoy", nombre: "Hoy", es: (t) => !!t.vence && diasHasta(mediodia(t.vence)) === 0 },
  { clave: "semana", nombre: "Próximos 7 días", es: (t) => !!t.vence && diasHasta(mediodia(t.vence)) > 0 && diasHasta(mediodia(t.vence)) <= 7 },
  { clave: "despues", nombre: "Más adelante", es: (t) => !!t.vence && diasHasta(mediodia(t.vence)) > 7 },
  { clave: "sin_fecha", nombre: "Sin fecha", es: (t) => !t.vence },
];

/**
 * Lista de pendientes del abogado sobre sus procesos. Al cumplirlas salen de aquí,
 * pero quedan en el historial de tareas de cada proceso.
 */
export function TareasVista() {
  const { tareas, procesos, novedades, procesoPorId, cambiarTarea, seleccion, soloDestacados, busqueda, nuevaTarea } = useBandeja();
  const [proceso, setProceso] = useState("todos");
  const [hecha, setHecha] = useState<Tarea | null>(null);
  const abiertaId = seleccion?.tipo === "tarea" ? seleccion.id : null;

  const q = busqueda.trim().toLowerCase();
  const visibles = tareas
    .filter(abierta)
    .filter((t) => proceso === "todos" || t.procesoId === proceso)
    .filter((t) => !soloDestacados || procesoPorId(t.procesoId).destacado)
    .filter((t) => !q || `${t.titulo} ${procesoPorId(t.procesoId).despacho} ${t.procesoId}`.toLowerCase().includes(q))
    .sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999") || a.creada.localeCompare(b.creada));
  const conRespuesta = new Set(visibles.filter((t) => esEspera(t) && respuestaPara(t, novedades)).map((t) => t.id));
  const conTareas = procesos.filter((p) => tareas.some((t) => abierta(t) && t.procesoId === p.id));

  useEffect(() => {
    if (!hecha) return;
    const t = setTimeout(() => setHecha(null), 6000);
    return () => clearTimeout(t);
  }, [hecha]);

  return (
    <div className="mx-auto max-w-4xl pb-24">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2">
        <div>
          <h2 className="text-sm font-semibold">Tareas</h2>
          <p className="text-xs text-muted-foreground">{visibles.length ? `${visibles.length} por hacer` : "Nada pendiente"}</p>
        </div>
        <div className="flex items-center gap-2">
          <FiltroDestacados cuantos={procesos.filter((p) => p.destacado).length} compacto />
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-8 max-w-64 items-center gap-2 rounded-md border px-2.5 text-xs outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-muted/50">
              <span className="truncate">{proceso === "todos" ? "Todos los procesos" : procesoPorId(proceso).despacho}</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-96">
              <DropdownMenuRadioGroup value={proceso} onValueChange={(v) => setProceso(String(v))}>
                <DropdownMenuRadioItem value="todos" closeOnClick>
                  Todos los procesos
                </DropdownMenuRadioItem>
                {conTareas.map((p) => (
                  <DropdownMenuRadioItem key={p.id} value={p.id} closeOnClick>
                    <span className="min-w-0">
                      <span className="block truncate">{p.despacho}</span>
                      <span className="block font-mono text-[11px] text-muted-foreground">{radCorto(p.radicado)}</span>
                    </span>
                    <span className="ml-auto pr-5 tabular-nums text-muted-foreground">{tareas.filter((t) => abierta(t) && t.procesoId === p.id).length}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="px-4 pt-4">
        <button
          onClick={() => nuevaTarea(proceso === "todos" ? undefined : proceso)}
          className="flex h-11 w-full items-center gap-2 rounded-lg border border-dashed px-3 text-left text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
        >
          <Plus className="size-4" /> Nueva tarea
        </button>
      </div>

      {visibles.length === 0 && (
        <p className="px-6 py-14 text-center text-sm text-muted-foreground">
          {tareas.some(abierta) ? "Ninguna tarea coincide con el filtro." : "No tienes tareas pendientes. Agrega una arriba o desde un proceso."}
        </p>
      )}

      {[
        // Las esperas que ya tienen respuesta del despacho van primero: hay que decidir qué sigue.
        { clave: "respuesta", nombre: "Llegó respuesta del despacho", es: (t: Tarea) => conRespuesta.has(t.id) },
        ...GRUPOS.map((g) => ({ ...g, es: (t: Tarea) => !conRespuesta.has(t.id) && g.es(t) })),
      ].map((g) => {
        const del = visibles.filter(g.es);
        if (!del.length) return null;
        return (
          <section key={g.clave} className="px-4 pt-5">
            <h3 className={`mb-1.5 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider ${g.clave === "vencidas" ? "text-rose-700" : g.clave === "respuesta" ? "text-amber-800" : "text-muted-foreground"}`}>
              {g.nombre}
              <span className="font-normal tabular-nums">{del.length}</span>
            </h3>
            <ul className="divide-y rounded-lg border">
              {del.map((t) => (
                <FilaTarea
                  key={t.id}
                  t={t}
                  resaltada={abiertaId === t.id}
                  onCompletar={() => {
                    cambiarTarea(t.id, { estado: "cumplida" });
                    setHecha(t);
                  }}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <p className="px-5 pt-6 text-xs text-muted-foreground">
        Las tareas completadas salen de esta lista y quedan en el historial de tareas de cada proceso. Las fechas las pones tú: LitiGO no calcula términos.
      </p>

      {hecha && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-foreground px-4 py-2.5 text-sm text-background shadow-lg">
          <span className="max-w-[36ch] truncate">{esEspera(hecha) ? "Espera cerrada" : "Completada"}: {hecha.titulo}</span>
          <button
            className="font-semibold underline-offset-2 hover:underline"
            onClick={() => {
              cambiarTarea(hecha.id, { estado: hecha.estado });
              setHecha(null);
            }}
          >
            Deshacer
          </button>
        </div>
      )}
    </div>
  );
}

const campo = "h-8 rounded-md border bg-background px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";
const campoG = "h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Qué tipo de tarea es y en qué estado deja el proceso. Lo declara el abogado: LitiGO no deduce términos. */
export const TIPOS_TAREA: { tipo: TipoTarea; nombre: string; ejemplos: string }[] = [
  { tipo: "notificado", nombre: "Responder al despacho", ejemplos: "Contestar, subsanar, apelar, aportar pruebas" },
  { tipo: "impulso", nombre: "Radicar o impulsar", ejemplos: "Memorial, demanda o solicitud de impulso" },
  { tipo: "despacho", nombre: "Esperar decisión del juez", ejemplos: "Seguimiento mientras está al despacho" },
  { tipo: "secretaria", nombre: "Gestión en secretaría", ejemplos: "Notificaciones, oficios, peritajes, fijación de fecha" },
  { tipo: "cerrado", nombre: "Suspensión o cierre", ejemplos: "Acuerdo, prejudicialidad, archivo" },
];

/** Tipo de tarea que sugiere una novedad: una decisión o un estado piden responder; un memorial, esperar. */
export function tipoSugerido(n: Novedad): TipoTarea | undefined {
  if (n.tipo === "Providencia" || n.tipo === "Auto" || n.tipo === "Estado") return "notificado";
  if (n.tipo === "Memorial") return "despacho";
  return undefined;
}

/**
 * Modal para crear una tarea: pide el radicado (si no está en tus procesos, lo agrega), la tarea,
 * el tipo (que fija el estado del proceso mientras la tarea esté abierta) y, si quieres, para cuándo.
 */
export function ModalTarea({ procesoId, tipoInicial, desde, cerrar }: { procesoId?: string; tipoInicial?: TipoTarea; desde?: string; cerrar: () => void }) {
  const { procesos, crearTarea, irA } = useBandeja();
  // Solo procesos que ya están en tu lista: no se crean tareas sobre procesos a los que no estás vinculado.
  const [elegido, setElegido] = useState<string | null>(procesoId ?? null);
  const [busca, setBusca] = useState("");
  const [titulo, setTitulo] = useState("");
  const [tipo, setTipo] = useState<TipoTarea | null>(tipoInicial ?? null);
  const [vence, setVence] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const proceso = elegido ? procesos.find((p) => p.id === elegido) : undefined;
  const q = busca.trim().toLowerCase();
  const digitos = busca.replace(/\D/g, "");
  // Busca por dígitos del radicado (con o sin guiones) o por despacho, clase o ciudad.
  const coinciden = procesos.filter((p) =>
    !q ? true : (digitos.length >= 3 && p.radicado.includes(digitos)) || `${p.despacho} ${p.clase} ${p.ciudad}`.toLowerCase().includes(q)
  );
  const ajeno = digitos.length === 23 && !procesos.some((p) => p.radicado === digitos);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!proceso) return setError("Elige uno de tus procesos.");
    if (!titulo.trim()) return setError("Escribe la tarea.");
    if (!tipo) return setError("Elige el tipo de tarea.");
    setError("");
    setEnviando(true);
    try {
      const id = await crearTarea({ radicado: proceso.radicado, titulo, tipo, vence: vence || null });
      cerrar();
      irA("tareas", { tipo: "tarea", id });
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  const rapidas: [string, string][] = [
    ["Hoy", hoyISO()],
    ["Mañana", masDias(1)],
    ["En 1 semana", masDias(7)],
  ];

  return (
    <Dialog.Root open onOpenChange={(o) => !o && cerrar()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-popover shadow-xl transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <form onSubmit={enviar} className="flex min-h-0 flex-col">
            <div className="flex items-start justify-between gap-4 border-b px-6 pt-5 pb-4">
              <div>
                <Dialog.Title className="text-base font-semibold">Nueva tarea</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">
                  {desde ? <>Por la novedad «{desde}». </> : null}El tipo de tarea define el estado del proceso mientras esté abierta.
                </Dialog.Description>
              </div>
              <Dialog.Close className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar">
                <X className="size-4" />
              </Dialog.Close>
            </div>

            <div className="space-y-4 overflow-y-auto px-6 py-5">
              <div className="space-y-1.5">
                <label htmlFor="tarea-rad" className="text-sm font-medium">
                  Proceso
                </label>
                {proceso ? (
                  <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
                    <Check className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{proceso.despacho}</span>
                      <span className="block truncate font-mono text-xs text-muted-foreground">{formatoRadicado(proceso.radicado)}</span>
                    </span>
                    {!procesoId && (
                      <button
                        type="button"
                        onClick={() => {
                          setElegido(null);
                          setTimeout(() => document.getElementById("tarea-rad")?.focus(), 0);
                        }}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
                      >
                        Cambiar
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <input
                      id="tarea-rad"
                      autoFocus
                      value={busca}
                      onChange={(e) => {
                        setBusca(e.target.value);
                        const d = e.target.value.replace(/\D/g, "");
                        const exacto = d.length === 23 && procesos.find((p) => p.radicado === d);
                        if (exacto) setElegido(exacto.id);
                      }}
                      placeholder="Digita los 23 dígitos o busca por despacho"
                      autoComplete="off"
                      className={campoG}
                    />
                    {ajeno ? (
                      <p className="text-xs text-destructive">
                        Ese radicado no está en tus procesos. Solo puedes crear tareas en procesos en los que estás vinculado: agrégalo primero con el botón +.
                      </p>
                    ) : (
                      <ul className="max-h-48 overflow-y-auto rounded-md border" role="listbox" aria-label="Tus procesos">
                        {coinciden.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">Ninguno de tus procesos coincide.</li>}
                        {coinciden.map((p) => (
                          <li key={p.id}>
                            <button type="button" onClick={() => setElegido(p.id)} className="block w-full px-3 py-1.5 text-left hover:bg-muted">
                              <span className="block truncate text-sm">{p.despacho}</span>
                              <span className="block truncate font-mono text-xs text-muted-foreground">
                                {formatoRadicado(p.radicado)} · {nombreProceso(p).replace(/ \d{4}-\d{5}$/, "")}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tarea-titulo" className="text-sm font-medium">
                  Tarea
                </label>
                <input
                  id="tarea-titulo"
                  autoFocus={!!procesoId}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  maxLength={160}
                  placeholder="Ej.: Radicar memorial de pruebas"
                  className={campoG}
                />
              </div>

              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">Tipo de tarea</legend>
                <div className="grid gap-1.5">
                  {TIPOS_TAREA.map((t) => (
                    <label
                      key={t.tipo}
                      className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ring ${tipo === t.tipo ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                    >
                      <input type="radio" name="tipo" checked={tipo === t.tipo} onChange={() => setTipo(t.tipo)} className="sr-only" />
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: COLOR_ESTADO[t.tipo] }} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">
                          {t.nombre}
                          {esEspera(t) && <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">· seguimiento, solo se cierra</span>}
                        </span>
                        <span className="block text-xs text-muted-foreground">{t.ejemplos}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-1.5">
                <span className="text-sm font-medium">
                  Para cuándo <span className="font-normal text-muted-foreground">(opcional, la fecha la pones tú)</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {rapidas.map(([n, v]) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setVence(vence === v ? "" : v)}
                      className={`h-8 rounded-md border px-2.5 text-xs ${vence === v ? "border-primary bg-primary/5 font-medium text-primary" : "hover:bg-muted/50"}`}
                    >
                      {n}
                    </button>
                  ))}
                  <input type="date" value={vence} min={hoyISO()} onChange={(e) => setVence(e.target.value)} aria-label="Fecha" className={campo} />
                </div>
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>

            <div className="flex justify-end gap-2 border-t px-6 py-4">
              <Button type="button" variant="ghost" onClick={cerrar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={enviando}>
                {enviando && <Loader2 className="animate-spin" />} Crear tarea
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Una tarea: proceso, nombre y fecha límite si la tiene. Solo se marca en curso o completada. */
function FilaTarea({ t, resaltada, onCompletar }: { t: Tarea; resaltada: boolean; onCompletar: () => void }) {
  const { procesoPorId, novedades, irA } = useBandeja();
  const p = procesoPorId(t.procesoId);
  const ref = useRef<HTMLLIElement>(null);
  const dias = t.vence ? diasHasta(mediodia(t.vence)) : null;
  const espera = esEspera(t);
  const respuesta = espera ? respuestaPara(t, novedades) : undefined;

  // Si se llega desde la agenda o la línea de tiempo, la tarea se trae a la vista.
  useEffect(() => {
    if (resaltada) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [resaltada]);

  return (
    <li ref={ref} className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${resaltada ? "bg-accent/50" : respuesta ? "bg-amber-50/60" : ""}`}>
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ background: t.tipo ? COLOR_ESTADO[t.tipo] : "var(--color-slate-300)" }}
        title={TIPOS_TAREA.find((x) => x.tipo === t.tipo)?.nombre}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug">{t.titulo}</span>
        <button onClick={() => irA("procesos", { tipo: "proceso", id: p.id })} className="mt-0.5 block max-w-full truncate text-left text-xs text-muted-foreground hover:text-primary hover:underline">
          {nombreProceso(p)} · {p.despacho}
        </button>
        {espera && (
          <span className={`mt-1 block truncate text-xs ${respuesta ? "font-medium text-amber-800" : "text-muted-foreground"}`}>
            {respuesta ? `Llegó respuesta: «${respuesta.titulo}» · ${diaMes(respuesta.fecha)}` : `Esperando al despacho desde el ${diaMes(t.creada)}`}
          </span>
        )}
      </span>
      {t.vence && dias !== null && <Pill texto={textoVence(t.vence)} tono={dias < 0 ? "rosa" : tonoUrgencia(dias)} />}
      <AccionTarea t={t} respuesta={!!respuesta} onCompletar={onCompletar} />
    </li>
  );
}

/**
 * Un solo botón que avanza la tarea. Las de acción: Empezar → En curso · Terminar.
 * Las de espera no se "empiezan": solo se cierran, y el botón se destaca cuando llega respuesta del despacho.
 */
function AccionTarea({ t, respuesta = false, onCompletar, compacta = false }: { t: Tarea; respuesta?: boolean; onCompletar: () => void; compacta?: boolean }) {
  const { cambiarTarea } = useBandeja();
  const alto = compacta ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-xs";
  if (esEspera(t))
    return (
      <button
        onClick={onCompletar}
        title="Ya no esperas nada de esta tarea: ciérrala"
        className={`${alto} shrink-0 rounded-md border font-medium transition-colors ${respuesta ? "border-amber-600 bg-amber-600 text-white hover:bg-amber-700" : "text-muted-foreground hover:bg-muted"}`}
      >
        Cerrar espera
      </button>
    );
  if (t.estado === "en_curso")
    return (
      <span className="flex shrink-0 items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
          <span className="size-1.5 animate-pulse rounded-full bg-primary" /> En curso
        </span>
        <button onClick={onCompletar} className={`${alto} inline-flex items-center gap-1 rounded-md bg-emerald-700 font-medium text-white transition-colors hover:bg-emerald-800`}>
          <Check className="size-3.5" strokeWidth={3} /> Terminar
        </button>
      </span>
    );
  return (
    <button
      onClick={() => cambiarTarea(t.id, { estado: "en_curso" })}
      className={`${alto} inline-flex shrink-0 items-center gap-1 rounded-md border border-primary/40 font-medium text-primary transition-colors hover:bg-primary/5`}
    >
      <Play className="size-3 fill-current" /> Empezar
    </button>
  );
}

/** Historial de tareas de un proceso (todas, también las cumplidas y descartadas), para el detalle del proceso. */
export function TareasDelProceso({ p }: { p: Proceso }) {
  const { tareas, novedades, cambiarTarea, irA, nuevaTarea } = useBandeja();
  const [verTodo, setVerTodo] = useState(false);
  const estado = clasificar(p, novedades, tareas);
  const del = tareas.filter((t) => t.procesoId === p.id);
  const pendientes = del.filter(abierta).sort((a, b) => (a.vence ?? "9999").localeCompare(b.vence ?? "9999"));
  const cerradas = del.filter((t) => !abierta(t)).sort((a, b) => b.actualizada.localeCompare(a.actualizada));
  const mostradas = verTodo ? cerradas : cerradas.slice(0, 3);

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tareas</h2>
        <Button variant="outline" size="sm" onClick={() => nuevaTarea(p.id)}>
          <Plus /> Nueva tarea
        </Button>
      </div>
      <p className="mt-2 text-sm">
        <span className="mr-2 inline-block size-2.5 rounded-full align-middle" style={{ background: COLOR_ESTADO[estado.estado] }} />
        <span className="font-medium">{ESTADOS_PROCESALES[estado.estado].corto}</span>{" "}
        <span className="text-muted-foreground">{estado.porTarea
            ? `· según tu tarea «${estado.porTarea.titulo}»`
            : estado.superada && estado.por
              ? `· el despacho registró «${estado.por.titulo}» después de tu tarea «${estado.superada.titulo}»`
              : "· deducido de la última actuación"}</span>
      </p>
      {pendientes.length > 0 && (
        <ul className="mt-3 divide-y rounded-lg border">
          {pendientes.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2">
              <span className="size-2 shrink-0 rounded-full" style={{ background: t.tipo ? COLOR_ESTADO[t.tipo] : "var(--color-slate-300)" }} />
              <button onClick={() => irA("tareas", { tipo: "tarea", id: t.id })} className="min-w-0 flex-1 truncate text-left text-sm hover:text-primary">
                {t.titulo}
              </button>
              {t.vence && <Pill texto={textoVence(t.vence)} tono={diasHasta(mediodia(t.vence)) < 0 ? "rosa" : tonoUrgencia(diasHasta(mediodia(t.vence)))} />}
              <AccionTarea t={t} compacta respuesta={esEspera(t) && !!respuestaPara(t, novedades)} onCompletar={() => cambiarTarea(t.id, { estado: "cumplida" })} />
            </li>
          ))}
        </ul>
      )}
      {cerradas.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium text-muted-foreground">Historial de tareas</p>
          <ol className="mt-2 space-y-2">
            {mostradas.map((t) => (
              <li key={t.id} className="flex items-baseline gap-3 text-sm">
                <span className={`mt-1.5 size-2 shrink-0 self-start rounded-full ${t.estado === "cumplida" ? "bg-emerald-500" : "bg-slate-300"}`} />
                <span className="min-w-0 flex-1">
                  <span className={t.estado === "descartada" ? "text-muted-foreground line-through" : ""}>{t.titulo}</span>
                  <span className="block text-xs text-muted-foreground">
                    Creada el {diaMes(t.creada)} · {ACCION_TAREA[t.estado].toLowerCase()} el {fechaLarga(t.actualizada, false)}
                  </span>
                </span>
                {t.estado === "descartada" && (
                  <button onClick={() => cambiarTarea(t.id, { estado: "pendiente" })} className="shrink-0 text-xs text-muted-foreground hover:text-foreground hover:underline">
                    Reabrir
                  </button>
                )}
              </li>
            ))}
          </ol>
          {cerradas.length > 3 && (
            <button onClick={() => setVerTodo(!verTodo)} className="mt-2 text-xs font-medium text-primary hover:underline">
              {verTodo ? "Ver menos" : `Ver las ${cerradas.length} tareas cerradas`}
            </button>
          )}
        </div>
      )}
      {!del.length && <p className="mt-2 text-xs text-muted-foreground">Aún no tienes tareas en este proceso.</p>}
    </section>
  );
}
