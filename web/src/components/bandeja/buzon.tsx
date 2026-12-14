"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Mail, Reply, Search, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { buscarEnGmail, conectarGmail, desconectarGmail, getCapacidades, getEstadoGmail, type Capacidades, type EstadoGmail } from "@/lib/api";
import type { Novedad } from "@/lib/data";
import { useBandeja } from "./estado";

// Lo que dice la URL al volver de Google (api/gmail.ts).
const REGRESO: Record<string, string> = {
  conectado: "Gmail conectado. Leyendo los correos de la Rama Judicial…",
  cancelado: "No se conectó: cancelaste en Google.",
  sin_permiso: "No se conectó: Google no entregó el permiso de lectura. Vuelve a intentarlo y deja marcada la casilla de Gmail.",
  vencido: "El enlace para conectar venció. Vuelve a intentarlo.",
  error: "Gmail no respondió. Intenta de nuevo en un momento.",
};

function haceCuanto(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return "hace menos de 1 min";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `hace ${h} h` : `hace ${Math.round(h / 24)} d`;
}

/**
 * Buzón (vista Revisión): conectar el Gmail con permiso de solo lectura, buscar ahora y desconectar.
 * Solo se muestra si el servidor tiene configurado Google (capacidades.gmail).
 */
export function TarjetaBuzon() {
  const { recargar } = useBandeja();
  const [cap, setCap] = useState<Capacidades | null>(null);
  const [estado, setEstado] = useState<EstadoGmail | null>(null);
  const [automatico, setAutomatico] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  // La tarjeta se monta en el navegador, después de cargar la bandeja.
  const [mensaje, setMensaje] = useState(() => {
    const g = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("gmail");
    return g ? (REGRESO[g] ?? REGRESO.error) : "";
  });
  const leia = useRef(false);

  useEffect(() => {
    getCapacidades().then(setCap);
    const p = new URLSearchParams(window.location.search);
    if (p.has("gmail")) {
      p.delete("gmail");
      window.history.replaceState(null, "", `${window.location.pathname}${p.size ? `?${p}` : ""}`);
    }
  }, []);

  // Mientras lee, se pregunta cada 3 segundos; al terminar se recarga la bandeja con lo que trajo.
  const leyendo = estado?.leyendo;
  useEffect(() => {
    if (!cap?.gmail) return;
    let vigente = true;
    const pedir = () =>
      getEstadoGmail()
        .then((e) => {
          if (!vigente) return;
          if (leia.current && !e.leyendo) {
            recargar?.();
            setMensaje(e.ultimaLectura ? "Listo: los correos de la Rama Judicial ya están en tus novedades." : "");
          }
          leia.current = e.leyendo;
          setEstado(e);
        })
        .catch(() => {});
    pedir();
    const t = leyendo ? setInterval(pedir, 3000) : undefined;
    return () => {
      vigente = false;
      clearInterval(t);
    };
  }, [cap?.gmail, leyendo, recargar]);

  if (!cap?.gmail || !estado) return null;

  const hacer = async (accion: () => Promise<unknown>, despues?: string) => {
    setOcupado(true);
    try {
      await accion();
      if (despues !== undefined) setMensaje(despues);
      setEstado(await getEstadoGmail());
    } catch (e) {
      setMensaje((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="mt-10" aria-labelledby="buzon">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="buzon" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Buzón
        </h2>
        <span className="text-xs text-muted-foreground">Gmail · solo lectura</span>
      </div>
      <div className="mt-3 border-y py-4">
        {estado.conectado ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex min-w-0 items-start gap-2 text-sm">
              <Mail className="mt-0.5 size-4 shrink-0 text-emerald-700" />
              <span className="min-w-0">
                Conectado como <span className="break-all font-medium">{estado.correo}</span>
                {estado.leyendo ? " · leyendo…" : estado.ultimaLectura ? ` · revisado ${haceCuanto(estado.ultimaLectura)}` : ""}
                <span className="block text-xs text-muted-foreground">
                  {estado.automatico ? "Revisión automática: se lee en cada revisión programada." : "Sin revisión automática: la conexión dura una hora."}
                </span>
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={ocupado || estado.leyendo} onClick={() => hacer(buscarEnGmail, "Leyendo los correos de la Rama Judicial…")}>
                {estado.leyendo ? <Loader2 className="animate-spin" /> : <Search />} Buscar ahora
              </Button>
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => hacer(desconectarGmail, "Gmail desconectado: se anuló el permiso en Google.")}>
                <Unplug /> Desconectar
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              {estado.correo && <p className="mb-1 text-muted-foreground">La conexión con {estado.correo} venció.</p>}
              {cap.gmailAutomatico && estado.automaticoDisponible && (
                <label className="flex items-center gap-2">
                  <Checkbox checked={automatico} onCheckedChange={(v) => setAutomatico(Boolean(v))} />
                  Revisar automáticamente
                </label>
              )}
            </div>
            <Button size="sm" className="w-full sm:w-auto" disabled={ocupado} onClick={() => hacer(() => conectarGmail(automatico))}>
              <Mail /> Conectar mi Gmail (solo lectura)
            </Button>
          </div>
        )}
        {mensaje && (
          <p role="status" className="mt-3 text-sm">
            {mensaje}
          </p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">LitiGO solo lee correos de la Rama Judicial. No guarda su contenido ni envía nada.</p>
      </div>
    </section>
  );
}

/**
 * "Responder (borrador)" en una novedad que llegó por correo: plantillas de trámite que se abren en el Gmail
 * (o el programa de correo) del abogado. La app no envía: él revisa, completa lo que va entre [corchetes] y decide.
 */
export function BotonesRespuesta({ n }: { n: Novedad }) {
  const r = n.respuestaCorreo;
  if (!r) return null;
  const abrir = (url: string) => window.open(url, "_blank", "noopener,noreferrer");
  return (
    <>
      {r.enGmail && (
        <a href={r.enGmail} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[0.8rem] font-medium hover:bg-muted [&_svg]:size-3.5">
          <ExternalLink /> Ver en Gmail
        </a>
      )}
      {r.borradores.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[0.8rem] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5">
            <Reply /> Responder (borrador)
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Abrir en Gmail · a {r.borradores[0].para}</DropdownMenuLabel>
              {r.borradores.map((b) => (
                <DropdownMenuItem key={b.accion} onClick={() => abrir(b.gmail)}>
                  {b.titulo}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>En otro programa de correo</DropdownMenuLabel>
              {r.borradores.map((b) => (
                <DropdownMenuItem key={b.accion} onClick={() => (window.location.href = b.mailto)}>
                  {b.titulo}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-xs text-muted-foreground">Completa lo que va entre [corchetes]. LitiGO no envía nada.</p>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
