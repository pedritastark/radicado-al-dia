"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2 } from "lucide-react";
import { probarPush } from "@/lib/api";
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
