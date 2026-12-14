"use client";

import { AlertTriangle, BellRing, CalendarClock, Clock, FolderLock, ListChecks, MessageSquareReply } from "lucide-react";
import { diaMes, diasHasta, hora, type Proceso } from "@/lib/data";
import { hitoVigente, NOTA_HITO, riesgoAudiencia, textoHito, type Hito } from "@/lib/alertas";
import { esEspera, respuestaPara } from "@/lib/estado-procesal";
import { tituloNovedad } from "./detalle";
import { ActivarAvisosEnlace } from "./avisos";
import { useBandeja } from "./estado";
import { abierta, textoVence } from "./tareas";

type Tono = "rojo" | "ambar" | "azul" | "gris";
interface Item {
  clave: string;
  tono: Tono;
  icono: React.ElementType;
  texto: React.ReactNode;
  proceso: Proceso;
  /** Rótulo del recordatorio de la fecha ("Audiencia en 3 días"), el mismo que el aviso push. */
  hito?: string;
  accion: string;
  ir: () => void;
}

const TONO: Record<Tono, { barra: string; icono: string }> = {
  rojo: { barra: "border-l-red-600", icono: "bg-red-50 text-red-700" },
  ambar: { barra: "border-l-amber-500", icono: "bg-amber-50 text-amber-700" },
  azul: { barra: "border-l-primary", icono: "bg-primary/8 text-primary" },
  gris: { barra: "border-l-slate-300", icono: "bg-muted text-muted-foreground" },
};
const radCorto = (r: string) => `${r.slice(12, 16)}-${r.slice(16, 21)}`;
const nombre = (p: Proceso) => `${p.reserva ? "Reservado" : p.clase || p.jurisdiccion} ${radCorto(p.radicado)}`;
const DIAS_RECORDAR = 5;
// Lo que falta una semana o tres días va en gris; el día hábil anterior y el mismo día, más arriba.
const cerca = (h: Hito) => h === "hoy" || h === "anterior";

/**
 * Urgente: una sola cola, ordenada por urgencia, con lo que pide atención del abogado.
 * Solo junta y ordena lo que ya está en la app: no calcula términos ni dice qué hacer en el proceso.
 */
export function LoDeHoy() {
  const { procesos, novedades, tareas, audiencias, irA } = useBandeja();
  const items: Item[] = [];
  const conRiesgo = new Set<string>();

  // 1. Expedientes que no podrás abrir el día de la audiencia.
  for (const p of procesos) {
    const r = riesgoAudiencia(p, audiencias);
    if (!r) continue;
    conRiesgo.add(p.id);
    const que = r.motivo === "sin_acceso" ? "No tienes acceso al expediente" : r.motivo === "vencido" ? `El acceso al expediente venció el ${diaMes(r.vence!)}` : `El acceso al expediente vence el ${diaMes(r.vence!)}`;
    items.push({
      clave: `riesgo-${p.id}`,
      tono: p.solicitudAcceso ? "ambar" : "rojo",
      icono: FolderLock,
      texto: (
        <>
          <b>{que}</b> y tienes <b>{r.audiencia.tipo}</b> el {diaMes(r.audiencia.fecha)} a las {hora(r.audiencia.fecha)}
          {p.solicitudAcceso && <span className="text-muted-foreground"> · ya lo pediste el {diaMes(p.solicitudAcceso)}</span>}
        </>
      ),
      proceso: p,
      hito: textoHito("audiencia", r.audiencia.fecha),
      accion: p.solicitudAcceso ? "Ver" : "Pedir acceso",
      ir: () => irA("procesos", { tipo: "proceso", id: p.id }),
    });
  }

  // 2. Notificaciones dirigidas a ti, sin revisar.
  for (const n of novedades.filter((n) => n.paraTi && !n.leida)) {
    const p = procesos.find((x) => x.id === n.procesoId);
    if (!p) continue;
    items.push({
      clave: `nov-${n.id}`,
      tono: "rojo",
      icono: BellRing,
      texto: (
        <>
          <b>Te notificaron:</b> {tituloNovedad(n, p)} <span className="text-muted-foreground">· {diaMes(n.fecha)}</span>
        </>
      ),
      proceso: p,
      accion: "Revisar",
      ir: () => irA("novedades", { tipo: "novedad", id: n.id }),
    });
  }

  // 3. Esperas con respuesta del despacho, y tareas desde 3 días antes de su fecha (la cadencia de los avisos).
  for (const t of tareas.filter(abierta)) {
    const p = procesos.find((x) => x.id === t.procesoId);
    if (!p) continue;
    const resp = esEspera(t) ? respuestaPara(t, novedades) : undefined;
    const h = t.vence ? hitoVigente("tarea", t.vence) : null;
    if (resp)
      items.push({
        clave: `resp-${t.id}`,
        tono: "ambar",
        icono: MessageSquareReply,
        texto: (
          <>
            <b>Llegó respuesta</b> a tu espera «{t.titulo}»: {resp.titulo} <span className="text-muted-foreground">· {diaMes(resp.fecha)}</span>
          </>
        ),
        proceso: p,
        accion: "Ver tarea",
        ir: () => irA("tareas", { tipo: "tarea", id: t.id }),
      });
    else if (h)
      items.push({
        clave: `tarea-${t.id}`,
        tono: h.hito === "vencido" ? "rojo" : h.hito === "hoy" ? "ambar" : "gris",
        icono: ListChecks,
        texto: (
          <>
            <b>{textoVence(t.vence!)}:</b> {t.titulo}
            {t.estado === "en_curso" && <span className="text-muted-foreground"> · en curso</span>}
          </>
        ),
        proceso: p,
        hito: h.texto,
        accion: "Ver tarea",
        ir: () => irA("tareas", { tipo: "tarea", id: t.id }),
      });
  }

  // 4. Audiencias desde 7 días antes (la cadencia de los avisos). Las que tienen el acceso en riesgo ya salieron arriba.
  for (const a of audiencias) {
    const h = hitoVigente("audiencia", a.fecha);
    const p = procesos.find((x) => x.id === a.procesoId);
    if (!h || !p || (conRiesgo.has(p.id) && riesgoAudiencia(p, audiencias)?.audiencia.id === a.id)) continue;
    items.push({
      clave: `aud-${a.id}`,
      tono: cerca(h.hito) ? "azul" : "gris",
      icono: CalendarClock,
      texto: (
        <>
          <b>{a.tipo}</b> el {diaMes(a.fecha)} a las {hora(a.fecha)} <span className="text-muted-foreground">· {a.modalidad === "Sin confirmar" ? "modalidad sin confirmar" : a.modalidad.toLowerCase()}</span>
        </>
      ),
      proceso: p,
      hito: h.texto,
      accion: "Ver",
      ir: () => irA("agenda", { tipo: "audiencia", id: a.id }),
    });
  }

  // 5. Accesos vencidos o que vencen en 7 días o menos (la cadencia de los avisos) y que aún no pides.
  // Los que afectan una audiencia ya salieron arriba.
  for (const p of procesos.filter((p) => !conRiesgo.has(p.id) && !p.solicitudAcceso && p.acceso.vence && p.acceso.estado !== "sin_acceso" && p.acceso.estado !== "sin_vencimiento")) {
    const vencido = p.acceso.estado === "vencido";
    const h = vencido ? null : hitoVigente("enlace", p.acceso.vence!);
    if (!vencido && !h) continue;
    items.push({
      clave: `acc-${p.id}`,
      tono: vencido ? "ambar" : h && cerca(h.hito) ? "ambar" : "gris",
      icono: AlertTriangle,
      texto: <b>{vencido ? `El acceso al expediente venció el ${diaMes(p.acceso.vence!)}` : `El acceso al expediente vence el ${diaMes(p.acceso.vence!)}`}</b>,
      proceso: p,
      hito: textoHito("enlace", p.acceso.vence!),
      accion: "Pedir acceso",
      ir: () => irA("procesos", { tipo: "proceso", id: p.id }),
    });
  }

  // 6. Accesos que pediste hace días y el despacho no ha respondido.
  for (const p of procesos.filter((p) => p.solicitudAcceso && -diasHasta(p.solicitudAcceso) >= DIAS_RECORDAR && !conRiesgo.has(p.id))) {
    items.push({
      clave: `ped-${p.id}`,
      tono: "gris",
      icono: Clock,
      texto: (
        <>
          <b>Pediste acceso hace {-diasHasta(p.solicitudAcceso!)} días</b> y el despacho no ha compartido el enlace
        </>
      ),
      proceso: p,
      accion: "Volver a pedir",
      ir: () => irA("procesos", { tipo: "proceso", id: p.id }),
    });
  }

  const orden: Tono[] = ["rojo", "ambar", "azul", "gris"];
  items.sort((a, b) => orden.indexOf(a.tono) - orden.indexOf(b.tono));

  // Misma forma que las demás tarjetas del Resumen: alto fijo y lista con scroll propio.
  return (
    <section className="flex min-h-[320px] flex-col overflow-hidden rounded-xl border bg-card shadow-sm lg:min-h-0">
      <div className="flex items-center gap-2 px-5 pt-4 pb-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          Urgente
          <span className={`rounded-full px-1.5 text-[11px] font-medium leading-5 tabular-nums ${items.some((i) => i.tono === "rojo") ? "bg-red-100 text-red-700" : "bg-muted text-muted-foreground"}`}>{items.length}</span>
        </h2>
        <ActivarAvisosEnlace />
      </div>
      {items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">Nada urgente hoy: no hay notificaciones para ti, tareas vencidas ni accesos en riesgo.</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-4">
          {items.map((it) => (
            <li key={it.clave}>
              <button
                onClick={it.ir}
                className={`group flex w-full items-start gap-3 rounded-lg border border-l-4 ${TONO[it.tono].barra} bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted/40`}
              >
                <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md ${TONO[it.tono].icono}`}>
                  <it.icono className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  {it.hito && (
                    <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground" title={NOTA_HITO}>
                      {it.hito}
                    </span>
                  )}
                  <span className="line-clamp-3 text-sm leading-snug text-foreground/90 [&_b]:font-semibold [&_b]:text-foreground">{it.texto}</span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate text-muted-foreground">
                      {nombre(it.proceso)} · {it.proceso.despacho}
                    </span>
                    <span className="shrink-0 font-medium text-primary group-hover:underline">{it.accion}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
