"use client";

import { useEffect, useId, useState } from "react";
import { BellOff, BellRing, Loader2, Mail } from "lucide-react";
import { cambiarPreferencias, getCapacidades, getPreferencias, probarPush, probarResumenCorreo, type Preferencias } from "@/lib/api";
import { activarAvisos, desactivarAvisos, estadoAvisos, type EstadoAvisos } from "@/lib/avisos";

/** Estado de los avisos del navegador en este dispositivo, con acciones para activarlos, probarlos y apagarlos. */
export function useAvisos() {
  const [estado, setEstado] = useState<EstadoAvisos>("cargando");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    estadoAvisos().then(setEstado).catch(() => setEstado("no_soportado"));
  }, []);
  const correr = (f: () => Promise<EstadoAvisos | void>) => async () => {
    setOcupado(true);
    setError("");
    try {
      const e = await f();
      if (e) setEstado(e);
    } catch (err) {
      setError((err as Error).message || "No se pudieron activar los avisos.");
    }
    setOcupado(false);
  };
  return {
    estado,
    ocupado,
    error,
    activar: correr(activarAvisos),
    desactivar: correr(desactivarAvisos),
    probar: correr(async () => {
      await probarPush();
    }),
  };
}

/** Fila para el menú de notificaciones. */
export function AvisosDispositivo() {
  const { estado, ocupado, error, activar, desactivar, probar } = useAvisos();
  if (estado === "cargando") return null;
  return (
    <div className="border-b px-3 py-2.5 text-xs">
      <div className="flex items-center gap-2.5">
        {estado === "activo" ? <BellRing className="size-4 shrink-0 text-emerald-700" /> : <BellOff className="size-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-foreground">
            {estado === "activo" ? "Avisos activos en este navegador" : estado === "bloqueado" ? "Avisos bloqueados" : estado === "no_soportado" ? "Este navegador no admite avisos" : "Recibe lo urgente aunque LitiGO esté cerrado"}
          </span>
          <span className="block text-muted-foreground">
            {estado === "bloqueado" ? "Permítelos en la configuración del sitio del navegador." : "Informativos: no reemplazan la notificación judicial."}
          </span>
        </span>
        {ocupado ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : estado === "activo" ? (
          <span className="flex shrink-0 gap-1">
            <button onClick={probar} className="rounded-md px-2 py-1 font-medium text-primary hover:bg-primary/5">
              Probar
            </button>
            <button onClick={desactivar} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-muted">
              Apagar
            </button>
          </span>
        ) : estado === "inactivo" ? (
          <button onClick={activar} className="shrink-0 rounded-md bg-primary px-2.5 py-1 font-medium text-primary-foreground hover:bg-primary/90">
            Activar
          </button>
        ) : null}
      </div>
      {error && <p className="mt-1.5 text-destructive">{error}</p>}
    </div>
  );
}

/** Enlace pequeño para la tarjeta Urgente: solo aparece mientras los avisos no estén activos. */
export function ActivarAvisosEnlace() {
  const { estado, ocupado, activar } = useAvisos();
  if (estado !== "inactivo") return null;
  return (
    <button onClick={activar} disabled={ocupado} className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs text-foreground/70 hover:text-primary">
      {ocupado ? <Loader2 className="size-3.5 animate-spin" /> : <BellRing className="size-3.5" />} Avisarme
    </button>
  );
}

/**
 * Resumen diario por correo, en el mismo menú que los avisos del navegador. Solo aparece si el servidor tiene SMTP
 * (capacidades.correoDiario) y no está en modo jurado (preferencias.disponible). Se envía solo al correo del abogado.
 */
export function ResumenCorreo() {
  const id = useId();
  const [pref, setPref] = useState<Preferencias | null>(null);
  const [ocupado, setOcupado] = useState<"" | "cambiar" | "probar">("");
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    getCapacidades()
      .then((c) => (c.correoDiario ? getPreferencias() : null))
      .then((p) => vivo && setPref(p))
      .catch(() => vivo && setPref(null));
    return () => {
      vivo = false;
    };
  }, []);
  if (!pref?.disponible) return null;

  const cambiar = async () => {
    setOcupado("cambiar");
    setMensaje(null);
    try {
      setPref(await cambiarPreferencias({ resumenDiario: !pref.resumenDiario }));
    } catch (e) {
      setMensaje({ ok: false, texto: (e as Error).message || "No se pudo guardar." });
    }
    setOcupado("");
  };
  const probar = async () => {
    setOcupado("probar");
    setMensaje(null);
    try {
      await probarResumenCorreo();
      setMensaje({ ok: true, texto: "Listo: revisa tu correo en unos minutos." });
    } catch (e) {
      setMensaje({ ok: false, texto: (e as Error).message || "No se pudo enviar." });
    }
    setOcupado("");
  };

  return (
    <div className="border-b px-3 py-2.5 text-xs">
      <div className="flex items-start gap-2.5">
        <Mail className={`mt-0.5 size-4 shrink-0 ${pref.resumenDiario ? "text-emerald-700" : "text-muted-foreground"}`} aria-hidden />
        <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
          <span className="block font-medium text-foreground">Recibir el resumen diario en mi correo (6:30 a. m., días hábiles)</span>
          <span id={`${id}-nota`} className="block text-muted-foreground">
            Solo a tu correo, con radicados, fechas y enlaces. Sin contenido de los procesos.
          </span>
        </label>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={pref.resumenDiario}
          aria-describedby={`${id}-nota`}
          disabled={ocupado !== ""}
          onClick={cambiar}
          className="-m-2 shrink-0 rounded-full p-2 outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60"
        >
          <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${pref.resumenDiario ? "bg-primary" : "bg-muted-foreground/30"}`}>
            <span className={`size-4 rounded-full bg-white shadow transition-transform ${pref.resumenDiario ? "translate-x-4" : ""}`} />
          </span>
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6.5">
        <button
          type="button"
          onClick={probar}
          disabled={ocupado !== ""}
          className="-mx-2 inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-primary hover:bg-primary/5 disabled:opacity-60"
        >
          {ocupado === "probar" && <Loader2 className="size-3.5 animate-spin" />} Enviarme uno de prueba
        </button>
        {mensaje && (
          <span role="status" className={mensaje.ok ? "text-emerald-700" : "text-destructive"}>
            {mensaje.texto}
          </span>
        )}
      </div>
    </div>
  );
}
