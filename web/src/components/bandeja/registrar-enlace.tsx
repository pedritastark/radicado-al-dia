"use client";

import { useState } from "react";
import { AlertTriangle, ClipboardPaste, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatoRadicado } from "@/lib/data";
import { leerCorreoPegado, registrarAcceso, type LecturaCorreo } from "@/lib/api";
import { useBandeja } from "./estado";
import { campoModal, ModalFormulario, SelectorProceso } from "./modal";

const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

/**
 * Registrar a mano el enlace de un expediente: para quien no conectó su buzón, o cuando el despacho
 * respondió por otro medio. Se puede pegar el correo del despacho para llenar los campos.
 * Idea tomada de VIGILO (MIT). Solo se guardan el radicado, el enlace y las fechas: el texto pegado
 * y la clave temporal no se guardan.
 */
export function ModalEnlace({ procesoId, cerrar }: { procesoId?: string; cerrar: () => void }) {
  const { procesos, agregarProceso, recargar } = useBandeja();
  const [seleccion, setSeleccion] = useState<string | null>(procesoId ?? null);
  const [texto, setTexto] = useState("");
  const [lectura, setLectura] = useState<LecturaCorreo | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  // Radicado que vino en el correo pero no está en los procesos: se agrega al guardar.
  const [nuevoRadicado, setNuevoRadicado] = useState<string | null>(null);
  const [enlace, setEnlace] = useState("");
  const [recibido, setRecibido] = useState(hoyISO());
  const [vence, setVence] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function leer() {
    if (!texto.trim()) return setError("Pega primero el correo del despacho.");
    setError("");
    setLeyendo(true);
    try {
      const l = await leerCorreoPegado(texto);
      setLectura(l);
      // El texto ya no hace falta: se borra de la pantalla.
      setTexto("");
      if (l.enlace) setEnlace(l.enlace);
      if (l.vence) setVence(l.vence);
      if (l.recibido) setRecibido(l.recibido);
      if (!procesoId && l.radicados.length === 1) {
        const r = l.radicados[0];
        if (procesos.some((p) => p.radicado === r)) {
          setSeleccion(r);
          setNuevoRadicado(null);
        } else {
          setSeleccion(null);
          setNuevoRadicado(r);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setLeyendo(false);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const radicado = seleccion ?? nuevoRadicado;
    if (!radicado) return setError("Elige el proceso al que corresponde el enlace.");
    if (!/^https:\/\/\S+$/.test(enlace.trim())) return setError("El enlace debe empezar por https://");
    if (vence && recibido && vence < recibido) return setError("El vencimiento no puede ser anterior al día en que llegó el enlace.");
    setError("");
    setEnviando(true);
    try {
      if (!seleccion && nuevoRadicado) await agregarProceso(nuevoRadicado);
      await registrarAcceso({ radicado, enlace: enlace.trim(), vence: vence || null, recibido: recibido || null });
      await recargar();
      cerrar();
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  const pegarDelPortapapeles = async () => {
    try {
      setTexto(await navigator.clipboard.readText());
    } catch {
      document.getElementById("enlace-correo")?.focus();
    }
  };

  return (
    <ModalFormulario
      titulo="Registrar enlace del expediente"
      descripcion="Para un enlace que te compartió el despacho y no llegó por tu buzón conectado. LitiGO te avisará antes de que venza."
      accion="Guardar enlace"
      enviando={enviando}
      error={error}
      onSubmit={enviar}
      cerrar={cerrar}
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="enlace-correo" className="text-sm font-medium">
            Correo del despacho <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <button type="button" onClick={pegarDelPortapapeles} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            <ClipboardPaste className="size-3.5" /> Pegar
          </button>
        </div>
        <textarea
          id="enlace-correo"
          rows={3}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Pega aquí el correo completo, con De:, Fecha: y el enlace. Llenamos los campos por ti."
          className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">El texto y la clave temporal no se guardan.</p>
          <Button type="button" variant="outline" size="sm" onClick={leer} disabled={leyendo || !texto.trim()}>
            {leyendo && <Loader2 className="animate-spin" />} Leer correo
          </Button>
        </div>
      </div>

      {lectura && <ResultadoLectura l={lectura} />}

      {nuevoRadicado && !seleccion ? (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Proceso</p>
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span className="font-mono text-xs">{formatoRadicado(nuevoRadicado)}</span> no está en tus procesos: se agregará al guardar.{" "}
            <button type="button" onClick={() => setNuevoRadicado(null)} className="font-medium underline">
              Elegir otro
            </button>
          </div>
        </div>
      ) : (
        <SelectorProceso id="enlace-proceso" valor={seleccion} onCambiar={setSeleccion} fijo={Boolean(procesoId)} />
      )}

      <div className="space-y-1.5">
        <label htmlFor="enlace-url" className="text-sm font-medium">
          Enlace del expediente
        </label>
        <input id="enlace-url" type="url" required placeholder="https://…" value={enlace} onChange={(e) => setEnlace(e.target.value)} className={campoModal} />
        {lectura && lectura.otrosEnlaces.length > 0 && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">¿No es ese? Otros enlaces del correo</summary>
            <ul className="mt-1 space-y-1">
              {lectura.otrosEnlaces.map((u) => (
                <li key={u}>
                  <button type="button" onClick={() => setEnlace(u)} className="max-w-full truncate text-left text-primary hover:underline">
                    {u}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label htmlFor="enlace-recibido" className="text-sm font-medium">
            Llegó el
          </label>
          <input id="enlace-recibido" type="date" max={hoyISO()} value={recibido} onChange={(e) => setRecibido(e.target.value)} className={campoModal} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="enlace-vence" className="text-sm font-medium">
            Vence el <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <input id="enlace-vence" type="date" min={recibido || undefined} value={vence} onChange={(e) => setVence(e.target.value)} className={campoModal} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        LitiGO guarda solo el radicado, el enlace y las fechas. No abre el enlace ni da acceso: el acceso lo da el despacho.
      </p>
    </ModalFormulario>
  );
}

function ResultadoLectura({ l }: { l: LecturaCorreo }) {
  return (
    <div className="space-y-2 rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
      {l.remitente?.oficial && (
        <p className="flex items-start gap-2 text-emerald-800">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>
            Viene de un dominio oficial de la Rama: <span className="font-mono text-xs">{l.remitente.correo.split("@")[1]}</span>
          </span>
        </p>
      )}
      {l.avisos.map((a) => (
        <p key={a} className="flex items-start gap-2 text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>{a}</span>
        </p>
      ))}
      {l.claveRecibida && <p className="text-muted-foreground">El correo traía una clave temporal: no la guardamos. Consérvala en tu correo.</p>}
      {l.radicados.length > 1 && (
        <p className="text-muted-foreground">Radicados en el correo: {l.radicados.map(formatoRadicado).join(" · ")}</p>
      )}
    </div>
  );
}
