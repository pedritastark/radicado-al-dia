"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarPlus, ExternalLink, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aceptarPropuesta, descartarPropuesta, getCapacidades, getPropuestas, type PropuestaAudiencia } from "@/lib/api";
import { formatoRadicado, hora } from "@/lib/data";
import { useBandeja } from "./estado";

const ROTULO = "Leído con IA: verifica la fecha en el auto antes de confiar en ella.";
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MODALIDAD: Record<PropuestaAudiencia["modalidad"], string> = {
  virtual: "Virtual",
  presencial: "Presencial",
  mixta: "Mixta",
  sin_informar: "Modalidad sin informar",
};
/** Cuántas se ven en la Agenda antes de "Ver más": el calendario no debe quedar abajo. */
const VISIBLES = 3;

/** "5 mar 2027" */
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]} ${f.slice(0, 4)}`;

/** "Audiencia inicial · 5 mar 2027 · 9:00 a. m. · Virtual" */
export function resumenPropuesta(p: PropuestaAudiencia) {
  return [p.titulo, fechaCorta(p.fecha), p.hora ? hora(`${p.fecha}T${p.hora}:00-05:00`) : "hora sin confirmar", MODALIDAD[p.modalidad]].join(" · ");
}

/**
 * Audiencias que LitiGO encontró al leer los autos con IA. Son propuestas: nada entra a la agenda hasta que el
 * abogado la agrega. Con `novedadId` muestra solo las de ese auto (en su detalle); sin él, todas (arriba de la Agenda).
 * Solo se ve si el servidor tiene la IA activa o si quedan propuestas.
 */
export function PropuestasAudiencia({ novedadId, className = "" }: { novedadId?: string; className?: string }) {
  const { procesoPorId, recargar, ultimaSincronizacion } = useBandeja();
  const [ia, setIa] = useState(false);
  const [lista, setLista] = useState<PropuestaAudiencia[] | null>(null);
  const [todas, setTodas] = useState(false);

  const cargar = useCallback(() => {
    getPropuestas()
      .then((r) => setLista(r.propuestas))
      .catch(() => setLista((l) => l ?? []));
  }, []);

  useEffect(() => {
    getCapacidades().then((c) => setIa(c.ia));
  }, []);
  // La lectura de autos corre después de cada revisión de fuentes: se vuelve a pedir al terminar una y cada 2 minutos.
  useEffect(() => {
    const inicio = setTimeout(cargar, 0);
    const t = setInterval(cargar, 120_000);
    return () => {
      clearTimeout(inicio);
      clearInterval(t);
    };
  }, [cargar, ultimaSincronizacion]);

  if (!lista) return null;
  const propias = novedadId ? lista.filter((p) => p.novedadId === novedadId) : lista;
  const quitar = (id: string) => setLista((l) => l && l.filter((p) => p.id !== id));

  if (novedadId) {
    if (!propias.length) return null;
    return (
      <section aria-label="Audiencias propuestas por la IA" className={className}>
        <ul className="space-y-4">
          {propias.map((p) => (
            <Propuesta key={p.id} p={p} quitar={quitar} recargar={recargar} />
          ))}
        </ul>
        <Rotulo />
      </section>
    );
  }

  if (!ia && !propias.length) return null;
  const vistas = todas ? propias : propias.slice(0, VISIBLES);
  return (
    <section aria-label="Audiencias propuestas por la IA" className="border-b bg-muted/20 px-4 py-3 md:px-6">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Sparkles className="size-3.5" />
        Audiencias propuestas
        {propias.length > 0 && <span className="tabular-nums">· {propias.length}</span>}
      </h2>
      {!propias.length ? (
        <p className="mt-1 text-sm text-muted-foreground">
          LitiGO lee con IA los autos que fijan audiencia y te propone la fecha. Por ahora no hay propuestas.
        </p>
      ) : (
        <>
          <ul className="mt-2 divide-y">
            {vistas.map((p) => {
              const proceso = procesoPorId(p.procesoId);
              return (
                <Propuesta
                  key={p.id}
                  p={p}
                  quitar={quitar}
                  recargar={recargar}
                  proceso={proceso ? `${proceso.despacho} · ${formatoRadicado(proceso.radicado)}` : formatoRadicado(p.procesoId)}
                />
              );
            })}
          </ul>
          {propias.length > VISIBLES && (
            <button onClick={() => setTodas(!todas)} className="mt-1 text-xs font-medium text-primary underline-offset-4 hover:underline">
              {todas ? "Ver menos" : `Ver ${propias.length - VISIBLES} más`}
            </button>
          )}
          <Rotulo />
        </>
      )}
    </section>
  );
}

function Rotulo() {
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
      <Sparkles className="mt-px size-3 shrink-0" />
      {ROTULO}
    </p>
  );
}

function Propuesta({
  p,
  proceso,
  quitar,
  recargar,
}: {
  p: PropuestaAudiencia;
  proceso?: string;
  quitar: (id: string) => void;
  recargar: () => Promise<void>;
}) {
  const [horaEscrita, setHoraEscrita] = useState("");
  const [enviando, setEnviando] = useState<"" | "aceptar" | "descartar">("");
  const [error, setError] = useState("");

  async function decidir(accion: "aceptar" | "descartar") {
    setEnviando(accion);
    setError("");
    try {
      if (accion === "aceptar") await aceptarPropuesta(p.id, p.hora ? undefined : horaEscrita);
      else await descartarPropuesta(p.id);
      quitar(p.id);
      if (accion === "aceptar") await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando("");
    }
  }

  const falta = !p.hora && !horaEscrita;
  return (
    <li className="py-2.5 first:pt-1 last:pb-1">
      <p className="text-xs text-muted-foreground">LitiGO leyó el auto y encontró:</p>
      <p className="mt-0.5 text-sm font-semibold text-pretty">{resumenPropuesta(p)}</p>
      {proceso && <p className="mt-0.5 truncate text-xs text-muted-foreground">{proceso}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {p.fuenteUrl && (
          <a
            href={p.fuenteUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-7 items-center gap-1 rounded-md px-1 text-[0.8rem] font-medium text-primary underline-offset-4 hover:underline"
          >
            Ver el auto <ExternalLink className="size-3.5" />
          </a>
        )}
        {!p.hora && (
          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            Hora
            <input
              type="time"
              value={horaEscrita}
              onChange={(e) => setHoraEscrita(e.target.value)}
              className="h-7 rounded-md border bg-background px-1.5 text-sm text-foreground"
              aria-label="Hora de la audiencia (el auto no la dice o no se pudo comprobar)"
            />
          </label>
        )}
        <Button size="sm" onClick={() => decidir("aceptar")} disabled={!!enviando || falta} title={falta ? "Escribe la hora que dice el auto" : undefined}>
          {enviando === "aceptar" ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
          Agregar a la agenda
        </Button>
        <Button size="sm" variant="ghost" onClick={() => decidir("descartar")} disabled={!!enviando}>
          {enviando === "descartar" ? <Loader2 className="animate-spin" /> : <X />}
          Descartar
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
