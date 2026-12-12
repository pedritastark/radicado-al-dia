"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, CheckCheck, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NOVEDADES, diasHasta, fechaLarga, procesoPorId, type Novedad, type TipoNovedad } from "@/lib/data";
import { useBandeja } from "./estado";
import { coincide } from "./listas";
import { Pill, TONO_TIPO } from "./pill";

const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;

// Mismo orden que los colores: decisiones, notificaciones, audiencias, accesos y trámite.
const ORDEN_TIPO: TipoNovedad[] = ["Providencia", "Auto", "Estado", "Citación", "Expediente compartido", "Actuación", "Oficio", "Memorial"];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function nombreDia(iso: string) {
  const d = -diasHasta(iso);
  if (d === 0) return "Hoy";
  if (d === 1) return "Ayer";
  return cap(fechaLarga(iso, false));
}

/** Lista de novedades tipo correo (columna izquierda). Al abrir una, el detalle va a la derecha. */
export function NovedadesVista() {
  const { busqueda, esNueva, marcarTodas, seleccion, seleccionar, archivadas, archivar } = useBandeja();
  const [tipo, setTipo] = useState<TipoNovedad | null>(null);
  const [cerrados, setCerrados] = useState<Set<string>>(new Set());
  const [deshacer, setDeshacer] = useState<Novedad | null>(null);
  const abierta = seleccion?.tipo === "novedad" ? seleccion.id : null;

  const visibles = NOVEDADES.filter((n) => !archivadas.has(n.id) && coincide(procesoPorId(n.procesoId), busqueda, n.tipo));
  const items = visibles.filter((n) => !tipo || n.tipo === tipo).sort((a, b) => +new Date(b.fecha) - +new Date(a.fecha));
  const nuevas = visibles.filter((n) => esNueva(n.id)).length;
  const tipos = useMemo(() => [...new Set(visibles.map((n) => n.tipo))].sort((a, b) => ORDEN_TIPO.indexOf(a) - ORDEN_TIPO.indexOf(b)), [visibles]);

  const grupos = useMemo(() => {
    const m = new Map<string, Novedad[]>();
    for (const n of items) {
      const k = nombreDia(n.fecha);
      m.set(k, [...(m.get(k) ?? []), n]);
    }
    return [...m.entries()];
  }, [items]);

  useEffect(() => {
    if (!deshacer) return;
    const t = setTimeout(() => setDeshacer(null), 6000);
    return () => clearTimeout(t);
  }, [deshacer]);

  const alternarDia = (dia: string) =>
    setCerrados((prev) => {
      const s = new Set(prev);
      if (s.has(dia)) s.delete(dia);
      else s.add(dia);
      return s;
    });

  return (
    <>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Novedades</h2>
          <p className="text-xs text-muted-foreground">{nuevas ? `${nuevas} sin leer` : "Estás al día"}</p>
        </div>
        {nuevas > 0 && (
          <Button variant="ghost" size="sm" onClick={marcarTodas}>
            <CheckCheck /> Marcar todo leído
          </Button>
        )}
      </div>

      {tipos.length > 1 && (
        <div className="flex flex-wrap gap-1.5 border-b px-4 py-2.5" role="group" aria-label="Filtrar por tipo">
          {tipos.map((t) => {
            const on = tipo === t;
            return (
              <button
                key={t}
                onClick={() => setTipo(on ? null : t)}
                aria-pressed={on}
                className={`rounded-full transition-all ${on ? "ring-2 ring-foreground/70 ring-offset-1" : tipo ? "opacity-50 hover:opacity-100" : "hover:brightness-95"}`}
              >
                <Pill texto={`${t} ${visibles.filter((n) => n.tipo === t).length}`} tono={TONO_TIPO[t] ?? "gris"} className="px-2 text-[11px]" />
              </button>
            );
          })}
        </div>
      )}

      {items.length === 0 && (
        <p className="px-6 py-16 text-center text-sm text-muted-foreground">
          {busqueda || tipo ? "Ninguna novedad coincide." : "No tienes novedades pendientes. Estás al día."}
        </p>
      )}

      {grupos.map(([dia, lista]) => {
        const cerrado = cerrados.has(dia);
        const sinLeer = lista.filter((n) => esNueva(n.id)).length;
        return (
          <section key={dia}>
            <button
              onClick={() => alternarDia(dia)}
              aria-expanded={!cerrado}
              className="sticky top-0 z-10 flex w-full items-center gap-1.5 border-b bg-background/95 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase backdrop-blur hover:text-foreground"
            >
              <ChevronDown className={`size-3.5 transition-transform ${cerrado ? "-rotate-90" : ""}`} />
              {dia}
              <span className="font-normal normal-case tracking-normal">
                · {lista.length}
                {sinLeer > 0 && ` (${sinLeer} sin leer)`}
              </span>
            </button>
            {!cerrado && (
              <ul>
                {lista.map((n) => (
                  <FilaNovedad
                    key={n.id}
                    n={n}
                    nueva={esNueva(n.id)}
                    abierta={abierta === n.id}
                    onAbrir={() => seleccionar({ tipo: "novedad", id: n.id })}
                    onListo={() => {
                      archivar(n.id, true);
                      setDeshacer(n);
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      {deshacer && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-lg bg-foreground px-4 py-2.5 text-sm text-background shadow-lg">
          <span className="max-w-[36ch] truncate">
            Revisada: {deshacer.tipo} · {procesoPorId(deshacer.procesoId).despacho}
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
    </>
  );
}

/** Fila tipo correo: despacho (en negrilla si no se ha leído), radicado, tipo y fuente. Solo metadatos. */
function FilaNovedad({ n, nueva, abierta, onAbrir, onListo }: { n: Novedad; nueva: boolean; abierta: boolean; onAbrir: () => void; onListo: () => void }) {
  const p = procesoPorId(n.procesoId);
  return (
    <li className={`group/fila relative border-b ${abierta ? "bg-accent" : "hover:bg-muted/50"}`}>
      {abierta && <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" aria-hidden />}
      <button onClick={onAbrir} aria-current={abierta} className="flex w-full gap-3 py-3 pr-12 pl-4 text-left">
        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${nueva ? "bg-primary" : ""}`} aria-label={nueva ? "Sin leer" : undefined} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm ${nueva ? "font-semibold" : ""}`}>{p.reserva ? "Proceso con reserva" : p.despacho}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{radCorto(p.radicado)}</span>
            <Pill texto={n.tipo} tono={TONO_TIPO[n.tipo] ?? "gris"} className="px-2 text-[11px]" />
            <span>{n.fuente === "Publicaciones Procesales" ? "Publicaciones" : n.fuente}</span>
          </span>
        </span>
      </button>
      <button
        onClick={onListo}
        title="Listo, ya lo revisé: quitar de novedades"
        aria-label={`Marcar como revisada y quitar: ${n.tipo} del ${p.despacho}`}
        className="absolute top-1/2 right-3 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground/60 transition-colors hover:bg-emerald-100 hover:text-emerald-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Check className="size-[18px]" />
      </button>
    </li>
  );
}
