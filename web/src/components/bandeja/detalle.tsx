"use client";

import { COLOR_ETAPA } from "@/lib/etapas";
import { ubicacion } from "@/lib/ubicacion";
import { useState } from "react";
import { anotarEnBitacora, borradorAcceso, quitarAcceso, type BorradorAcceso } from "@/lib/api";
import { riesgoAudiencia } from "@/lib/alertas";
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Info,
  Loader2,
  Mail,
  ShieldAlert,
  History,
  Star,
  Video,
  MapPin,
  CircleHelp,
  X,
  ListPlus,
  Link2,
} from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ETAPAS,
  URL_FUENTE,
  canalAcceso,
  diaMes, solicitudConEtapas,
  diasHasta,
  fechaLarga,
  formatoRadicado,
  hora,
  nombreFuente,
  primeraFecha,
  textoAcceso,
  textoModalidad,
  type Fuente,
  type Novedad,
  type Audiencia,
  type Proceso,
  NOMBRE_SISTEMA,
  sistemaExpediente,
} from "@/lib/data";
import { IndicadorAcceso, useBandeja } from "./estado";
import { LineaDeTiempo } from "./linea-tiempo";
import { LineaNotificacion } from "./notificacion";
import { Pill, tonoUrgencia } from "./pill";
import { TareasDelProceso, tipoSugerido } from "./tareas";
import { DespuesDelMemorial } from "./decisiones-memorial";
import { HitoFicha } from "./hito";
import { AsistenteBoton } from "./asistente";
import { PropuestasAudiencia } from "./propuestas";
import { ModalEnlace } from "./registrar-enlace";
import { BotonesRespuesta } from "./buzon";

/** Un enlace con aspecto de botón. cn resuelve los bordes que se pisan entre variantes, igual que en <Button>. */
const boton = (v: Parameters<typeof buttonVariants>[0]) => cn(buttonVariants(v));

export function Detalle() {
  const { seleccion, procesos, novedades, solicitudes, audiencias, tareas } = useBandeja();
  // Lo seleccionado puede salir de la lista al actualizarse los datos.
  const lista = seleccion && { novedad: novedades, proceso: procesos, solicitud: solicitudes, audiencia: audiencias, tarea: tareas }[seleccion.tipo];
  if (!seleccion || !lista?.some((x) => x.id === seleccion.id)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
        <FolderOpen className="size-6 text-muted-foreground/60" />
        Selecciona un elemento para ver el detalle.
      </div>
    );
  }
  const buscar = (id: string) => procesos.find((p) => p.id === id)!;

  if (seleccion.tipo === "novedad") {
    const n = novedades.find((x) => x.id === seleccion.id)!;
    const p = buscar(n.procesoId);
    return (
      <Marco eyebrow={`${fechaLarga(n.fecha, false)} · ${nombreFuente(n.fuente)}`} titulo={tituloNovedad(n, p)} proceso={p} acciones={<AccionesNovedad n={n} />}>
        {!p.reserva && <LineaNotificacion n={n} />}
        {!p.reserva && <PropuestasAudiencia novedadId={n.id} />}
        {(p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && <AvisoAcceso p={p} />}
      </Marco>
    );
  }

  if (seleccion.tipo === "proceso") {
    const p = buscar(seleccion.id);
    return <DetalleProceso key={p.id} p={p} />;
  }

  if (seleccion.tipo === "solicitud") {
    const s = solicitudes.find((x) => x.id === seleccion.id)!;
    const p = buscar(s.procesoId);
    return (
      <Marco
        eyebrow="Solicitud · Memorial"
        titulo={s.asunto}
        proceso={p}
        acciones={<BotonFuente fuente={p.fuente} />}
      >
        {!solicitudConEtapas(s, p) ? (
          <section>
            <TituloSeccion>Estado del trámite</TituloSeccion>
            <p className="mt-3 text-sm">
              Radicado el <span className="first-letter:uppercase">{fechaLarga(primeraFecha(s), false)}</span>, según {s.canal}.
            </p>
            <Nota>
              Las etapas (recibida, incorporada, en revisión, tramitada) solo se conocen en los procesos de SAMAI. Para este proceso consulta el estado en la fuente.
            </Nota>
          </section>
        ) : (
        <section>
          <TituloSeccion>Estado del trámite</TituloSeccion>
          <ol className="mt-3">
            {ETAPAS.map((etapa, i) => {
              const hecha = i <= s.etapa;
              const actual = i === s.etapa;
              return (
                <li key={etapa} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < ETAPAS.length - 1 && (
                    <span
                      className={`absolute top-5 left-[9px] h-[calc(100%-12px)] w-0.5 -translate-x-px ${i < s.etapa ? COLOR_ETAPA[i + 1].punto : "bg-border"}`}
                    />
                  )}
                  <span
                    className={`relative z-10 mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-full border ${
                      hecha
                        ? `border-transparent ${COLOR_ETAPA[i].punto} text-white`
                        : "border-border bg-background"
                    }`}
                  >
                    {hecha && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <div className="flex flex-1 items-baseline justify-between gap-4">
                    <span
                      className={`text-sm ${actual ? "font-semibold" : hecha ? "" : "text-muted-foreground"}`}
                    >
                      {etapa}
                      {actual && i < ETAPAS.length - 1 && (
                        <span className="ml-2 font-normal text-muted-foreground">
                          · etapa actual
                        </span>
                      )}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {s.historial[i]
                        ? fechaLarga(s.historial[i], false)
                        : hecha
                          ? "Sin fecha en la fuente"
                          : "Pendiente"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        )}
        <DespuesDelMemorial s={s} />
        <Datos filas={[["Fuente", s.canal]]} proceso={p} />
        <Nota>
          La etapa se actualiza con lo que registra la fuente. Es informativa y
          no modifica términos.
          {s.inferida && " La última etapa se dedujo de otra actuación del proceso: confírmala en la fuente."}
        </Nota>
      </Marco>
    );
  }

  const a = audiencias.find((x) => x.id === seleccion.id)!;
  const p = buscar(a.procesoId);
  return <DetalleAudiencia a={a} p={p} />;
}

/**
 * Detalle de una audiencia en una sola vista, sin scroll: cuándo (fecha, hora y cuánto falta),
 * cómo (modalidad y sala o lugar), de qué proceso y si el expediente está abierto para prepararla.
 */
function DetalleAudiencia({ a, p }: { a: Audiencia; p: Proceso }) {
  return (
    <Marco eyebrow="Audiencia" titulo={a.tipo} proceso={p} acciones={<AccionesAudiencia a={a} p={p} />}>
      <FichaAudiencia a={a} p={p} />
    </Marco>
  );
}

function AccionesAudiencia({ a, p }: { a: Audiencia; p: Proceso }) {
  const pasada = diasHasta(a.fecha) < 0;
  const sala = a.lugar.startsWith("https://") ? a.lugar : null;
  if (pasada) return null;
  return (
    <>
      {sala && (
        <a href={sala} target="_blank" rel="noreferrer" className={boton({ size: "sm" })}>
          <Video /> Entrar a la sala<span className="hidden sm:inline"> virtual</span>
        </a>
      )}
      <Button variant="outline" size="sm" onClick={() => descargarIcs(a.tipo, a.fecha, p)}>
        <CalendarPlus /> <span className="sm:hidden">Calendario</span><span className="hidden sm:inline">Agregar a mi calendario</span>
      </Button>
    </>
  );
}

/** La tarjeta de la audiencia: hoja de calendario, hora, modalidad, datos del proceso y acceso al expediente. */
function FichaAudiencia({ a, p }: { a: Audiencia; p: Proceso }) {
  const dias = diasHasta(a.fecha);
  const pasada = dias < 0;
  const sala = a.lugar.startsWith("https://") ? a.lugar : null;
  const d = new Date(a.fecha);
  const mes = d.toLocaleDateString("es-CO", { month: "short", timeZone: "America/Bogota" }).replace(".", "");
  const diaSemana = d.toLocaleDateString("es-CO", { weekday: "long", timeZone: "America/Bogota" });
  const numero = d.toLocaleDateString("es-CO", { day: "numeric", timeZone: "America/Bogota" });
  const falta = pasada ? `Hace ${-dias} ${dias === -1 ? "día" : "días"}` : dias === 0 ? "Hoy" : dias === 1 ? "Mañana" : `En ${dias} días`;
  const Icono = a.modalidad === "Virtual" ? Video : a.modalidad === "Presencial" ? MapPin : CircleHelp;
  const datos: [string, React.ReactNode][] = [
    ["Proceso", p.reserva ? "Reservado" : p.clase || "Por confirmar"],
    ["Jurisdicción", p.jurisdiccion],
    ["Ciudad", p.ciudad || "Por confirmar"],
    ["Fuente", nombreFuente(a.fuente)],
  ];
  return (
    <div className="overflow-hidden rounded-xl border">
      <div className="flex items-stretch">
        {/* Hoja de calendario */}
        <div className="flex w-20 shrink-0 flex-col items-center justify-center border-r bg-muted/40 py-2.5 sm:w-24 sm:py-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">{mes}</span>
          <span className="text-3xl leading-none font-semibold tracking-tight tabular-nums sm:text-4xl">{numero}</span>
          <span className="mt-1 text-xs text-muted-foreground first-letter:uppercase">{diaSemana}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-4 py-2.5 sm:gap-2 sm:px-5 sm:py-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xl sm:text-2xl font-semibold tracking-tight tabular-nums">{hora(a.fecha)}</span>
            {pasada ? <Pill texto={falta} tono="gris" /> : <Pill texto={falta} tono={tonoUrgencia(dias)} />}
          </div>
          <p className="flex items-center gap-2 text-sm">
            <Icono className="size-4 shrink-0 text-muted-foreground" />
            <span className="font-medium">{textoModalidad(a)}</span>
            <span className="min-w-0 truncate text-muted-foreground">
              ·{" "}
              {sala ? (
                <a href={sala} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
                  enlace de la sala
                </a>
              ) : (
                a.lugar || "lugar por confirmar"
              )}
            </span>
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-px border-t bg-border sm:grid-cols-[1.6fr_1.3fr_0.8fr_1.3fr]">
        {datos.map(([k, v], i) => (
          // En el celular solo proceso y jurisdicción: ciudad y fuente se ven en el proceso.
          <div key={k} className={`min-w-0 bg-card px-4 py-2 sm:py-2.5 ${i > 1 ? "hidden sm:block" : ""}`}>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 line-clamp-1 text-sm leading-snug sm:line-clamp-2" title={typeof v === "string" ? v : undefined}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <div className="border-t px-4 py-2.5 sm:py-3">
        <Acceso key={`acceso-${p.id}`} proceso={p} compacto />
      </div>
    </div>
  );
}

/** Si el expediente no se podrá abrir el día de la audiencia, se dice arriba, antes que todo. */
function AvisoRiesgo({ a, p }: { a: Audiencia; p: Proceso }) {
  const { audiencias } = useBandeja();
  const r = riesgoAudiencia(p, audiencias, 365);
  if (!r || r.audiencia.id !== a.id) return null;
  const que = r.motivo === "sin_acceso" ? "No tienes acceso al expediente" : r.motivo === "vencido" ? `El acceso al expediente venció el ${diaMes(r.vence!)}` : `El acceso al expediente vence el ${diaMes(r.vence!)}, antes de esta audiencia`;
  return (
    <div className={`mx-4 mt-3 flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm sm:mx-6 sm:mt-4 sm:px-3.5 sm:py-2.5 ${p.solicitudAcceso ? "border-amber-200 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-900"}`}>
      <ShieldAlert className="mt-0.5 size-4 shrink-0" />
      <span>
        <b className="font-semibold">{que}.</b>{" "}
        <span className={p.solicitudAcceso ? "" : "hidden sm:inline"}>
          {p.solicitudAcceso ? `Ya lo pediste el ${diaMes(p.solicitudAcceso)}: te avisamos cuando llegue el enlace.` : "Pídelo con tiempo para preparar la audiencia: el botón está abajo, en el acceso."}
        </span>
      </span>
    </div>
  );
}

/** La audiencia en un modal, sobre la agenda. */
export function ModalAudiencia({ a, p, cerrar }: { a: Audiencia; p: Proceso; cerrar: () => void }) {
  const { irA } = useBandeja();
  const [copiado, setCopiado] = useState(false);
  return (
    <Dialog.Root open onOpenChange={(o) => !o && cerrar()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto rounded-xl border bg-popover shadow-xl transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <div className="flex items-start justify-between gap-4 px-4 pt-4 sm:px-6 sm:pt-5">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Audiencia</p>
              <Dialog.Title className="mt-1 text-lg leading-snug sm:text-xl font-semibold tracking-tight text-balance">{a.tipo}</Dialog.Title>
              <Dialog.Description render={<div />} className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span className="text-foreground">{p.despacho}</span>
                <span aria-hidden>·</span>
                <button
                  className="inline-flex items-center gap-1.5 font-mono text-xs hover:text-foreground"
                  onClick={() => {
                    navigator.clipboard?.writeText(p.radicado);
                    setCopiado(true);
                    setTimeout(() => setCopiado(false), 1500);
                  }}
                  title="Copiar radicado"
                >
                  {formatoRadicado(p.radicado)}
                  {copiado ? <Check className="size-3" /> : <Copy className="size-3" />}
                </button>
              </Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar">
              <X className="size-4" />
            </Dialog.Close>
          </div>
          <AvisoRiesgo a={a} p={p} />
          <div className="px-4 pt-3 sm:px-6 sm:pt-4">
            <FichaAudiencia a={a} p={p} />
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 sm:px-6 sm:pt-4">
            <AccionesAudiencia a={a} p={p} />
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => irA("procesos", { tipo: "proceso", id: p.id })}>
              Ver proceso
            </Button>
          </div>
          <p className="mx-4 mt-3 mb-4 flex gap-2 border-t pt-2.5 text-xs text-muted-foreground sm:mx-6 sm:mt-4 sm:mb-5 sm:pt-3">
            <Info className="mt-px size-3.5 shrink-0" />
            <span className="hidden sm:inline">Solo guardamos metadatos. El contenido del expediente permanece en la fuente oficial. Este aviso es informativo y no reemplaza la notificación judicial.</span>
            <span className="sm:hidden">Aviso informativo: no reemplaza la notificación judicial.</span>
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Marco({
  eyebrow,
  titulo,
  proceso,
  acciones,
  children,
}: {
  eyebrow: string;
  titulo: string;
  proceso: Proceso;
  acciones?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { seleccionar } = useBandeja();
  const [copiado, setCopiado] = useState(false);
  return (
    <article className="mx-auto max-w-3xl px-5 py-6 md:px-10 md:py-8">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 mb-4 md:hidden"
        onClick={() => seleccionar(null)}
      >
        <ArrowLeft /> Volver
      </Button>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {eyebrow}
      </p>
      <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-balance">
        {titulo}
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="text-foreground">{proceso.despacho}</span>
        <span className="hidden sm:inline">·</span>
        <button
          className="inline-flex items-center gap-1.5 font-mono text-xs hover:text-foreground"
          onClick={() => {
            navigator.clipboard?.writeText(proceso.radicado);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
          title="Copiar radicado"
        >
          {formatoRadicado(proceso.radicado)}
          {copiado ? <Check className="size-3" /> : <Copy className="size-3" />}
        </button>
      </div>
      {acciones && <div className="mt-5 flex flex-wrap gap-2">{acciones}</div>}
      {children && <div className="mt-6 space-y-8 border-t pt-6">{children}</div>}
      <p className="mt-10 flex gap-2 border-t pt-4 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" />
        Solo guardamos metadatos. El contenido del expediente permanece en la
        fuente oficial. Este aviso es informativo y no reemplaza la notificación
        judicial.
      </p>
    </article>
  );
}

function TituloSeccion({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </h2>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Datos({
  filas,
  proceso: p,
}: {
  filas: [string, React.ReactNode][];
  proceso: Proceso;
}) {
  const todas: [string, React.ReactNode][] = [
    ...filas,
    ["Jurisdicción", p.jurisdiccion],
    ["Clase de proceso", p.reserva ? "Reservado" : p.clase || "Por confirmar"],
    ["Ciudad", p.ciudad || "Por confirmar"],
  ];
  return (
    <section>
      <TituloSeccion>Datos del proceso</TituloSeccion>
      {p.reserva && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Proceso sometido a reserva. Solo se muestran el despacho, el radicado
          y el estado del acceso.
        </p>
      )}
      <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
        {todas.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="-mt-2 first-letter:uppercase sm:mt-0">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Acceso({ proceso: p, soloAcciones, compacto }: { proceso: Proceso; soloAcciones?: boolean; compacto?: boolean }) {
  const { confirmarSolicitudAcceso, recargar } = useBandeja();
  const [borrador, setBorrador] = useState<BorradorAcceso | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const [errorQuitar, setErrorQuitar] = useState("");
  const [preparando, setPreparando] = useState(false);
  const [error, setError] = useState("");
  const [copiado, setCopiado] = useState(false);
  const pedida = p.solicitudAcceso;
  const canal = canalAcceso(p);
  const sistema = NOMBRE_SISTEMA[sistemaExpediente(p)];
  const { estado, vence, compartido, enlace, idAcceso, registradoPorUsted } = p.acceso;
  const puedeAbrir = enlace && (estado === "vigente" || estado === "sin_vencimiento" || estado === "por_vencer");

  async function preparar() {
    setPreparando(true);
    setError("");
    try {
      setBorrador(await borradorAcceso(p.id));
    } catch (e) {
      setError((e as Error).message);
    }
    setPreparando(false);
  }
  const confirmar = () => {
    confirmarSolicitudAcceso(p.id);
    setBorrador(null);
  };
  // Solo los que registró el abogado: los del buzón vuelven en la siguiente revisión.
  async function quitar() {
    if (!idAcceso || !window.confirm("¿Quitar este enlace? Solo se borra de LitiGO: el acceso en el despacho no cambia.")) return;
    setQuitando(true);
    setErrorQuitar("");
    try {
      await quitarAcceso(idAcceso);
      await recargar();
    } catch (e) {
      setErrorQuitar((e as Error).message);
    }
    setQuitando(false);
  }

  return (
    <section>
      {!soloAcciones && !compacto && <TituloSeccion>Acceso al expediente</TituloSeccion>}
      <div className={`${soloAcciones || compacto ? "" : "mt-3"} flex flex-wrap items-center justify-between gap-4`}>
        <div className={`text-sm ${soloAcciones ? "hidden" : ""}`}>
          <IndicadorAcceso estado={estado} className="font-medium">
            {textoAcceso(p)}
          </IndicadorAcceso>
          <p className="mt-1 text-muted-foreground">
            {compartido
              ? `Expediente en ${sistema} · enlace ${registradoPorUsted ? "registrado por ti, llegó" : "recibido en tu correo"} el ${diaMes(compartido)}${vence ? ` · ${estado === "vencido" ? "venció" : "vence"} el ${fechaLarga(vence, false)}` : " · sin fecha de vencimiento"}`
              : canal === "samai"
                ? "Expediente en SAMAI · el acceso se pide en la Ventanilla Virtual del Consejo de Estado."
                : `Expediente en ${sistema} · el despacho aún no ha compartido el enlace a tu correo.`}
          </p>
        </div>
        {!borrador && (
          <div className="flex gap-2">
            {puedeAbrir && (
              <a
                href={enlace}
                target="_blank"
                rel="noreferrer"
                onClick={() => anotarEnBitacora("expediente", p.id)}
                className={boton({ variant: estado === "por_vencer" ? "outline" : "default", size: "sm" })}
              >
                <FolderOpen /> Abrir expediente
              </a>
            )}
            {!pedida && estado !== "vigente" && estado !== "sin_vencimiento" && (
              <Button size="sm" onClick={preparar} disabled={preparando}>
                {preparando ? <Loader2 className="animate-spin" /> : canal === "correo" ? <Mail /> : <ExternalLink />}{" "}
                {estado === "por_vencer" ? "Pedir renovación" : estado === "sin_acceso" ? "Solicitar acceso" : "Solicitar nuevo acceso"}
              </Button>
            )}
            {!soloAcciones && (
              <Button variant={pedida ? "outline" : "ghost"} size="sm" onClick={() => setRegistrando(true)} title="Para un enlace que no llegó por tu buzón conectado">
                <Link2 /> {pedida ? "Ya me llegó el enlace" : enlace ? "Registrar otro enlace" : "Registrar enlace"}
              </Button>
            )}
            {!soloAcciones && !compacto && registradoPorUsted && (
              <Button variant="ghost" size="sm" onClick={quitar} disabled={quitando} className="text-muted-foreground">
                {quitando ? <Loader2 className="animate-spin" /> : <X />} Quitar
              </Button>
            )}
          </div>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-destructive">No se pudo preparar la solicitud. {error}</p>}
      {errorQuitar && <p className="mt-3 text-sm text-destructive">No se pudo quitar el enlace. {errorQuitar}</p>}
      {registrando && <ModalEnlace procesoId={p.id} cerrar={() => setRegistrando(false)} />}

      {borrador && borrador.canal !== "correo" && (
        <div className="mt-4 rounded-md border px-4 py-3 text-sm">
          <p className="font-medium">Pídelo en SAMAI</p>
          <p className="mt-2 text-muted-foreground">{borrador.instrucciones}</p>
          <p className="mt-2 text-muted-foreground">
            Radicado: <span className="font-mono text-xs text-foreground">{formatoRadicado(p.radicado)}</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <a href={borrador.url} target="_blank" rel="noreferrer" className={boton({ size: "sm" })}>
              <ExternalLink /> Ir a SAMAI
            </a>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setBorrador(null)}>
                Cancelar
              </Button>
              <Button variant="outline" size="sm" onClick={confirmar}>
                <Check /> Ya la pedí
              </Button>
            </div>
          </div>
        </div>
      )}

      {borrador && borrador.canal === "correo" && (
        <div className="mt-4 rounded-md border">
          <div className="space-y-1.5 border-b px-4 py-3 text-sm">
            <p>
              <span className="inline-block w-14 text-muted-foreground">Para</span>
              {borrador.para ?? <span className="text-amber-700">No encontramos el correo del despacho: escríbelo tú al enviarlo.</span>}
            </p>
            <p>
              <span className="inline-block w-14 text-muted-foreground">Asunto</span>
              {borrador.asunto}
            </p>
          </div>
          <pre className="whitespace-pre-wrap px-4 py-3 font-sans text-sm leading-relaxed">{borrador.cuerpo}</pre>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5">
            <p className="text-xs text-muted-foreground">Borrador listo. Lo envías tú desde tu correo inscrito.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={() => setBorrador(null)}>
                Cancelar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(`${borrador.para ? `Para: ${borrador.para}\n` : ""}Asunto: ${borrador.asunto}\n\n${borrador.cuerpo}`);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 1500);
                }}
              >
                {copiado ? <Check /> : <Copy />} {copiado ? "Copiado" : "Copiar"}
              </Button>
              <a
                href={`mailto:${borrador.para ?? ""}?subject=${encodeURIComponent(borrador.asunto)}&body=${encodeURIComponent(borrador.cuerpo)}`}
                className={boton({ variant: "outline", size: "sm" })}
              >
                <Mail /> Abrir en mi correo
              </a>
              <Button size="sm" onClick={confirmar}>
                <Check /> Ya la envié
              </Button>
            </div>
          </div>
        </div>
      )}

      {pedida && (
        <p className="mt-4 flex items-center gap-2 rounded-md bg-muted px-3 py-2.5 text-sm">
          <Clock className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1">
            Marcaste la solicitud como {canal === "correo" ? "enviada" : `hecha en ${sistema}`} el {diaMes(pedida)} a las {hora(pedida)}
            {-diasHasta(pedida) >= 1 && ` (hace ${-diasHasta(pedida)} ${-diasHasta(pedida) === 1 ? "día" : "días"})`}. Te avisaremos cuando llegue el nuevo enlace.
          </span>
          {-diasHasta(pedida) >= 5 && !borrador && (
            <Button variant="outline" size="sm" onClick={preparar} disabled={preparando}>
              {preparando ? <Loader2 className="animate-spin" /> : <Mail />} Volver a pedir
            </Button>
          )}
        </p>
      )}
    </section>
  );
}

function BotonFuente({ fuente }: { fuente: Fuente }) {
  const url = URL_FUENTE[fuente];
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={boton({ variant: "outline", size: "sm" })}
    >
      <ExternalLink /> Ver en {nombreFuente(fuente)}
    </a>
  );
}

function BotonLeida({ n }: { n: Novedad }) {
  const { marcar } = useBandeja();
  const nueva = !n.leida;
  return (
    <Button variant="ghost" size="sm" onClick={() => marcar(n.id, nueva)}>
      <Check /> {nueva ? "Marcar como leída" : "Marcar como no leída"}
    </Button>
  );
}

/** La actuación tal como la registró la fuente, en mayúscula inicial. Con reserva, solo el tipo. */
export function tituloNovedad(n: Novedad, p: Proceso) {
  if (p.reserva) return n.tipo;
  const t = n.titulo.trim();
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

/**
 * Detalle de una novedad: qué pasó, en qué proceso y dónde verlo. Nada más.
 * Solo metadatos: sin anotación ni partes, y sin hora (las fuentes solo dan la fecha).
 */
export function AccionesNovedad({ n }: { n: Novedad }) {
  const { irA, nuevaTarea } = useBandeja();
  const doc = n.documento;
  const enlaceDoc = doc ? doc.enlaces[0] || doc.url || URL_FUENTE[doc.origen] : undefined;
  // Si la novedad llegó por correo, el enlace es el del proceso que trae la notificación (PR #3).
  const enlace = n.fuente === "Correo inscrito" ? n.enlaceCorreo : n.url || URL_FUENTE[n.fuente];
  return (
    <>
      {enlace && (
        <a href={enlace} target="_blank" rel="noreferrer" title={n.fuente === "Correo inscrito" ? "Abrir enlace del correo" : `Ver en ${nombreFuente(n.fuente)}`} className={boton({ size: "sm" })}>
          <ExternalLink /> {n.fuente === "Correo inscrito" ? "Abrir enlace del correo" : "Ver"}
        </a>
      )}
      {enlaceDoc && (
        <a href={enlaceDoc} target="_blank" rel="noreferrer" className={boton({ variant: "outline", size: "sm" })}>
          <FileText /> Documento
        </a>
      )}
      <BotonesRespuesta n={n} />
      <Button variant="outline" size="sm" onClick={() => nuevaTarea(n.procesoId, { tipo: tipoSugerido(n), desde: n.titulo })}>
        <ListPlus /> Crear tarea
      </Button>
      <Button variant="outline" size="sm" onClick={() => irA("procesos", { tipo: "proceso", id: n.procesoId })}>
        <FolderOpen /> Ver proceso
      </Button>
      <BotonLeida n={n} />
    </>
  );
}

/** Solo si el acceso al expediente pide acción: para leer la actuación completa hay que entrar. */
function AvisoAcceso({ p }: { p: Proceso }) {
  if (p.acceso.estado !== "vencido" && p.acceso.estado !== "por_vencer") return null;
  return (
    <p className="text-sm">
      <IndicadorAcceso estado={p.acceso.estado} className="font-medium">
        Expediente en {NOMBRE_SISTEMA[sistemaExpediente(p)]}: {textoAcceso(p).toLowerCase()}
      </IndicadorAcceso>
    </p>
  );
}

/** Detalle del proceso: la ficha y el acceso. El historial se abre aparte, en una vista limpia. */
function DetalleProceso({ p }: { p: Proceso }) {
  const [historial, setHistorial] = useState(false);
  const titulo = p.reserva ? "Proceso con reserva" : p.clase || "Proceso";

  if (historial) {
    return (
      <Marco
        eyebrow={`Historial · ${titulo}`}
        titulo="Línea de tiempo"
        proceso={p}
        acciones={
          <Button variant="outline" size="sm" onClick={() => setHistorial(false)}>
            <ArrowLeft /> Volver al proceso
          </Button>
        }
      >
        <LineaDeTiempo proceso={p} />
      </Marco>
    );
  }

  return (
    <Marco
      eyebrow={`Proceso · ${p.jurisdiccion}`}
      titulo={titulo}
      proceso={p}
      acciones={
        <>
          <Button size="sm" onClick={() => setHistorial(true)}>
            <History /> Ver historial
          </Button>
          <EstrellaBoton p={p} />
          <AsistenteBoton p={p} />
        </>
      }
    >
      <HitoFicha p={p} />
      <FichaProceso proceso={p} />
      <Acceso proceso={p} />
      <TareasDelProceso p={p} />
    </Marco>
  );
}

/** Botón con texto para destacar desde el detalle. */
function EstrellaBoton({ p }: { p: Proceso }) {
  const { destacar } = useBandeja();
  return (
    <Button variant="outline" size="sm" onClick={() => destacar(p.id, !p.destacado)} aria-pressed={!!p.destacado}>
      <Star className={p.destacado ? "text-amber-500" : ""} fill={p.destacado ? "currentColor" : "none"} />
      {p.destacado ? "Destacado" : "Destacar"}
    </Button>
  );
}

/** Ficha del proceso: un selector para ver una tabla a la vez, centrada. */
function FichaProceso({ proceso: p }: { proceso: Proceso }) {
  const { usuario } = useBandeja();
  const [vista, setVista] = useState<"datos" | "despacho">("datos");
  const opciones = [
    ["datos", "Datos del proceso"],
    ["despacho", "Despacho y representación"],
  ] as const;
  return (
    <section>
      <div className="flex justify-center">
        <div role="tablist" aria-label="Ficha del proceso" className="inline-flex rounded-md border bg-muted/50 p-0.5 text-xs">
          {opciones.map(([k, nombre]) => (
            <button
              key={k}
              role="tab"
              aria-selected={vista === k}
              onClick={() => setVista(k)}
              className={`rounded px-3 py-1.5 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                vista === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {nombre}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" className="mx-auto mt-3 max-w-xl rounded-lg border px-4 py-2">
        <dl className="divide-y text-sm">
          {vista === "datos" ? (
            <>
            <FilaC k="Jurisdicción">{p.jurisdiccion}</FilaC>
            <FilaC k="Clase">{p.reserva ? "Reservado" : p.clase || "Por confirmar"}</FilaC>
            <FilaC k="Municipio / Sede">
              {ubicacion(p).municipio} <span className="text-muted-foreground">· {ubicacion(p).departamento}</span>
            </FilaC>
            <FilaC k="Circuito">{ubicacion(p).circuito}</FilaC>
            <FilaC k="Distrito">{ubicacion(p).distrito}</FilaC>
            <FilaC k="Novedades desde">{p.fuente}</FilaC>
            </>
          ) : (
            <>
            <FilaC k="Despacho">{p.despacho}</FilaC>
            <FilaC k="Correo">
              <span className="break-all">{p.correoDespacho || "Por confirmar"}</span>
            </FilaC>
            <FilaC k="Tu cuenta">
              <span className="break-all">{usuario.nombre || usuario.correo}</span>
              {usuario.tarjeta && <span className="text-muted-foreground"> · {usuario.tarjeta}</span>}
            </FilaC>
            {p.reserva && (
              <p className="flex items-start gap-2 py-1.5 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" /> Proceso con reserva.
              </p>
            )}
            </>
          )}
        </dl>
      </div>
    </section>
  );
}

function FilaC({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-1.5">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export function descargarIcs(titulo: string, iso: string, p: Proceso) {
  const ini = new Date(iso);
  const fin = new Date(ini.getTime() + 60 * 60 * 1000);
  const f = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LitiGO//ES",
    "BEGIN:VEVENT",
    `UID:${p.radicado}-${f(ini)}`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(ini)}`,
    `DTEND:${f(fin)}`,
    `SUMMARY:${titulo}`,
    `DESCRIPTION:${p.despacho} · Rad. ${formatoRadicado(p.radicado)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `audiencia-${p.radicado}.ics`;
  a.click();
}

