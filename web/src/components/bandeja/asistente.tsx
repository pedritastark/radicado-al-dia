"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUp, CalendarDays, ExternalLink, FileText, Info, Loader2, MessageCircleQuestion, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ErrorApi, getCapacidades, preguntarAlAsistente, type CitaAsistente, type RespuestaAsistente, type TurnoAsistente } from "@/lib/api";
import { diaMes, formatoRadicado, type Proceso } from "@/lib/data";
import { useBandeja } from "./estado";

// Asistente del caso: preguntas sobre UN proceso, respondidas solo con lo que LitiGO tiene registrado.
// Cada párrafo trae sus citas (chips que abren la novedad, la audiencia o la fuente). Solo con IA configurada y sin reserva.

const AVISO = "Responde solo con lo registrado en las fuentes oficiales. No es consejo jurídico ni reemplaza la notificación.";
const FUERA = "Eso pide una valoración jurídica o un cálculo de términos: LitiGO no lo hace.";
const SIN_DATOS = "Eso no está en lo registrado de este proceso. LitiGO no lo deduce.";
const SUGERENCIAS = ["¿Qué pasó en el último mes?", "¿Cuál fue la última decisión?", "¿Tengo audiencias próximas?"];
const MAX = 500;
const TURNOS = 6;

type Intercambio = { pregunta: string; respuesta?: RespuestaAsistente; error?: string };

// Panel lateral en pantallas anchas; hoja inferior en el celular.
const ANCHO = "(min-width: 640px)";
function useEscritorio() {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(ANCHO);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(ANCHO).matches,
    () => true
  );
}

// "2026-12-01" se leería como medianoche UTC (el 30 de noviembre en Bogotá).
const fechaCita = (f: string) => diaMes(f.length === 10 ? `${f}T12:00:00-05:00` : f);

// Lo que se le recuerda al servidor de la conversación: solo texto, ya mostrado.
function comoTurno(i: Intercambio): TurnoAsistente | null {
  if (!i.respuesta) return null;
  const r = i.respuesta;
  const textos = [r.fueraDeAlcance && FUERA, r.sinDatos && !r.parrafos.length && SIN_DATOS, ...r.parrafos.map((p) => p.texto)].filter(Boolean);
  return { pregunta: i.pregunta, respuesta: textos.join("\n") };
}

/** Botón de la ficha del proceso. No aparece si el servidor no tiene IA o si el proceso tiene reserva. */
export function AsistenteBoton({ p }: { p: Proceso }) {
  const [ia, setIa] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [conversacion, setConversacion] = useState<Intercambio[]>([]);
  const escritorio = useEscritorio();

  useEffect(() => {
    let vivo = true;
    getCapacidades().then((c) => vivo && setIa(c.ia));
    return () => {
      vivo = false;
    };
  }, []);

  if (!ia || p.reserva) return null;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAbierto(true)}>
        <MessageCircleQuestion /> Preguntar sobre este proceso
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent
          side={escritorio ? "right" : "bottom"}
          className={escritorio ? "gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md" : "gap-0 rounded-t-xl data-[side=bottom]:h-[88dvh]"}
        >
          <Panel p={p} conversacion={conversacion} setConversacion={setConversacion} cerrar={() => setAbierto(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}

function Panel({
  p,
  conversacion,
  setConversacion,
  cerrar,
}: {
  p: Proceso;
  conversacion: Intercambio[];
  setConversacion: React.Dispatch<React.SetStateAction<Intercambio[]>>;
  cerrar: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [enCurso, setEnCurso] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [conversacion]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || enCurso || q.length > MAX) return;
    const historial = conversacion.map(comoTurno).filter((t): t is TurnoAsistente => !!t).slice(-TURNOS);
    setTexto("");
    setEnCurso(true);
    setConversacion((c) => [...c, { pregunta: q }]);
    let resultado: Partial<Intercambio>;
    try {
      resultado = { respuesta: await preguntarAlAsistente(p.radicado, q, historial) };
    } catch (e) {
      resultado = { error: e instanceof ErrorApi ? e.message : "No se pudo responder. Intenta de nuevo." };
    }
    setConversacion((c) => c.map((x, i) => (i === c.length - 1 ? { ...x, ...resultado } : x)));
    setEnCurso(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="border-b px-5 pt-5 pb-3 pr-12">
        <SheetTitle className="text-base font-semibold">Preguntar sobre este proceso</SheetTitle>
        <SheetDescription className="truncate text-xs">
          {p.despacho} · <span className="font-mono">{formatoRadicado(p.radicado)}</span>
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" aria-live="polite">
        {!conversacion.length && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Pregunta por las actuaciones, audiencias, memoriales o accesos de este proceso.</p>
            <div className="flex flex-col items-start gap-2">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviar(s)}
                  className="rounded-full border px-3 py-1.5 text-left text-sm transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        <ol className="space-y-5">
          {conversacion.map((x, i) => (
            <li key={i} className="space-y-2">
              <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm break-words">{x.pregunta}</p>
              {x.error ? (
                <p className="flex items-start gap-1.5 text-sm text-red-700">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" /> {x.error}
                </p>
              ) : x.respuesta ? (
                <Respuesta r={x.respuesta} cerrar={cerrar} />
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Revisando lo registrado…
                </p>
              )}
            </li>
          ))}
        </ol>
        <div ref={fin} />
      </div>

      <div className="border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar(texto);
          }}
          className="flex items-end gap-2"
        >
          <label htmlFor="pregunta-asistente" className="sr-only">
            Tu pregunta
          </label>
          <textarea
            id="pregunta-asistente"
            value={texto}
            onChange={(e) => setTexto(e.target.value.slice(0, MAX))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                enviar(texto);
              }
            }}
            rows={2}
            maxLength={MAX}
            placeholder="Escribe tu pregunta"
            className="min-h-11 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          <Button type="submit" size="icon-lg" disabled={!texto.trim() || enCurso} aria-label="Preguntar">
            {enCurso ? <Loader2 className="animate-spin" /> : <ArrowUp />}
          </Button>
        </form>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" /> {AVISO}
        </p>
      </div>
    </div>
  );
}

function Respuesta({ r, cerrar }: { r: RespuestaAsistente; cerrar: () => void }) {
  return (
    <div className="space-y-2.5 text-sm">
      <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Leído con IA: verifica en la fuente</p>
      {r.fueraDeAlcance && <Aviso>{FUERA}</Aviso>}
      {r.sinDatos && !r.parrafos.length && <Aviso>{SIN_DATOS}</Aviso>}
      {r.parrafos.map((p, i) => (
        <div key={i} className="space-y-1.5">
          <p className="leading-relaxed">{p.texto}</p>
          <div className="flex flex-wrap gap-1.5">
            {p.citas.map((c) => (
              <Chip key={c.id} c={c} cerrar={cerrar} />
            ))}
          </div>
        </div>
      ))}
      {r.sinDatos && r.parrafos.length > 0 && <p className="text-xs text-muted-foreground">Parte de lo que preguntaste no está en lo registrado.</p>}
      {r.descartados > 0 && (
        <p className="text-xs text-muted-foreground">
          Se omitió {r.descartados === 1 ? "un párrafo" : `${r.descartados} párrafos`} que no citaba una fuente de este proceso.
        </p>
      )}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">{children}</p>;
}

/** La cita abre la novedad o la audiencia en la bandeja; si no está ahí, la fuente oficial. */
function Chip({ c, cerrar }: { c: CitaAsistente; cerrar: () => void }) {
  const { novedades, audiencias, seleccionar } = useBandeja();
  const tipo = novedades.some((n) => n.id === c.id) ? "novedad" : audiencias.some((a) => a.id === c.id) ? "audiencia" : null;
  const Icono = tipo === "audiencia" ? CalendarDays : FileText;
  const contenido = (
    <>
      <Icono className="size-3 shrink-0" />
      <span className="max-w-[14rem] truncate">{c.tipo}</span>
      {c.fecha && <span className="shrink-0 text-muted-foreground">· {fechaCita(c.fecha)}</span>}
    </>
  );
  const clase = "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring";
  if (tipo) {
    return (
      <button
        type="button"
        title={c.tipo}
        className={`${clase} hover:bg-muted/60`}
        onClick={() => {
          cerrar();
          seleccionar({ tipo, id: c.id });
        }}
      >
        {contenido}
      </button>
    );
  }
  if (c.enlace) {
    return (
      <a href={c.enlace} target="_blank" rel="noreferrer" title={`${c.tipo}: ver en la fuente`} className={`${clase} text-primary hover:bg-muted/60`}>
        {contenido}
        <ExternalLink className="size-3 shrink-0" />
      </a>
    );
  }
  return (
    <span title={c.tipo} className={`${clase} text-muted-foreground`}>
      {contenido}
    </span>
  );
}
