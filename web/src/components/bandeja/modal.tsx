"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatoRadicado, type Proceso } from "@/lib/data";
import { useBandeja } from "./estado";

export const campoModal = "h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Cuadro centrado para los formularios de agregar: encabezado, cuerpo con scroll y pie con Cancelar / acción. */
export function ModalFormulario({
  titulo,
  descripcion,
  accion,
  enviando,
  deshabilitado = false,
  error,
  onSubmit,
  cerrar,
  children,
}: {
  titulo: string;
  descripcion: string;
  accion: string;
  enviando: boolean;
  deshabilitado?: boolean;
  error?: string;
  onSubmit: (e: React.FormEvent) => void;
  cerrar: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && cerrar()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-popover shadow-xl transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <form onSubmit={onSubmit} className="flex min-h-0 flex-col">
            <div className="flex items-start justify-between gap-4 border-b px-6 pt-5 pb-4">
              <div>
                <Dialog.Title className="text-base font-semibold">{titulo}</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">{descripcion}</Dialog.Description>
              </div>
              <Dialog.Close className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar">
                <X className="size-4" />
              </Dialog.Close>
            </div>
            <div className="space-y-4 overflow-y-auto px-6 py-5">
              {children}
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t px-6 py-4">
              <Button type="button" variant="ghost" onClick={cerrar}>
                Cancelar
              </Button>
              <Button type="submit" disabled={enviando || deshabilitado}>
                {enviando && <Loader2 className="animate-spin" />} {accion}
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Elegir uno de tus procesos: digitando los 23 dígitos o buscando por despacho, clase o ciudad.
 * Solo muestra procesos en los que estás vinculado; un radicado ajeno da un aviso.
 */
export function SelectorProceso({
  id,
  valor,
  onCambiar,
  fijo = false,
  ajenoTexto = "Ese radicado no está en tus procesos: agrégalo primero con el botón +.",
}: {
  id: string;
  valor: string | null;
  onCambiar: (procesoId: string | null) => void;
  fijo?: boolean;
  ajenoTexto?: string;
}) {
  const { procesos } = useBandeja();
  const [busca, setBusca] = useState("");
  const proceso = valor ? procesos.find((p) => p.id === valor) : undefined;
  const q = busca.trim().toLowerCase();
  const digitos = busca.replace(/\D/g, "");
  const coinciden = procesos.filter((p) =>
    !q ? true : (digitos.length >= 3 && p.radicado.includes(digitos)) || `${p.despacho} ${p.clase} ${p.ciudad}`.toLowerCase().includes(q)
  );
  const ajeno = digitos.length === 23 && !procesos.some((p) => p.radicado === digitos);

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        Proceso
      </label>
      {proceso ? (
        <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
          <Check className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{proceso.despacho}</span>
            <span className="block truncate font-mono text-xs text-muted-foreground">{formatoRadicado(proceso.radicado)}</span>
          </span>
          {!fijo && (
            <button
              type="button"
              onClick={() => {
                onCambiar(null);
                setTimeout(() => document.getElementById(id)?.focus(), 0);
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
            id={id}
            autoFocus
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value);
              const d = e.target.value.replace(/\D/g, "");
              const exacto = d.length === 23 && procesos.find((p) => p.radicado === d);
              if (exacto) onCambiar(exacto.id);
            }}
            placeholder="Digita los 23 dígitos o busca por despacho"
            autoComplete="off"
            className={campoModal}
          />
          {ajeno ? (
            <p className="text-xs text-destructive">{ajenoTexto}</p>
          ) : (
            <ul className="max-h-44 overflow-y-auto rounded-md border" role="listbox" aria-label="Tus procesos">
              {coinciden.length === 0 && <li className="px-3 py-2 text-xs text-muted-foreground">Ninguno de tus procesos coincide.</li>}
              {coinciden.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onCambiar(p.id)} className="block w-full px-3 py-1.5 text-left hover:bg-muted">
                    <span className="block truncate text-sm">{p.despacho}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">
                      {formatoRadicado(p.radicado)} · {resumenProceso(p)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

const resumenProceso = (p: Proceso) => (p.reserva ? "Proceso reservado" : p.clase || p.jurisdiccion);
