"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { CalendarPlus, FilePlus2, FolderPlus, ListChecks, Loader2, MapPin, Plus, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ETAPAS, formatoRadicado, type Proceso } from "@/lib/data";
import { ubicacion } from "@/lib/ubicacion";
import { COLOR_ETAPA } from "@/lib/etapas";
import { useBandeja } from "./estado";
import { campoModal, ModalFormulario, SelectorProceso } from "./modal";

const CLAVE_ETAPA = ["radicada", "recibida", "incorporada", "en_revision", "tramitada"] as const;
const hoyISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const campo = "h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Botón flotante para agregar a mano lo que no llegó solo: un proceso por radicado
 * un memorial radicado en ventanilla o de forma presencial, o una audiencia para la agenda.
 */
export function BotonAgregar() {
  const { nuevaTarea } = useBandeja();
  const [abierto, setAbierto] = useState<"proceso" | "solicitud" | "audiencia" | null>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Agregar"
          title="Agregar una tarea, un proceso, un memorial o una audiencia"
          className="fixed right-6 bottom-6 z-40 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background transition-transform outline-none hover:scale-105 focus-visible:ring-ring data-[popup-open]:rotate-45"
        >
          <Plus className="size-6" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" sideOffset={10} className="w-56">
          <DropdownMenuItem
            onClick={() => nuevaTarea()}
            className="gap-3 py-2"
          >
            <ListChecks />
            <span>Tarea</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setAbierto("proceso")} className="gap-3 py-2">
            <FolderPlus />
            <span>Proceso</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setAbierto("solicitud")} className="gap-3 py-2">
            <FilePlus2 />
            <span>Memorial</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setAbierto("audiencia")} className="gap-3 py-2">
            <CalendarPlus />
            <span>Agenda</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {abierto === "proceso" && <ModalProceso cerrar={() => setAbierto(null)} />}
      {abierto === "solicitud" && <FormSolicitud cerrar={() => setAbierto(null)} />}
      {abierto === "audiencia" && <FormAudiencia cerrar={() => setAbierto(null)} />}
    </>
  );
}

type Acceso = "samai" | "enlace" | "pendiente";

/** Lo que el radicado ya dice por sí solo: no hace falta pedirlo. */
function leerRadicado(r: string) {
  const entidad = r.slice(5, 7);
  const contencioso = ["03", "23", "33"].includes(entidad);
  const u = ubicacion({ radicado: r, jurisdiccion: contencioso ? "Contencioso administrativo" : "", ciudad: "" } as Proceso);
  const corporacion =
    entidad === "03" ? "Consejo de Estado" : entidad === "23" ? "Tribunal administrativo" : entidad === "33" ? "Juzgado administrativo" : entidad === "22" ? "Tribunal superior" : "Juzgado";
  return { contencioso, sede: u.municipio !== "Sin identificar" ? u.municipio : u.departamento, corporacion, anio: r.slice(12, 16), instancia: r.slice(21, 23) === "00" ? "Primera instancia" : `Instancia ${r.slice(21, 23)}` };
}

/**
 * Modal para agregar un proceso a mano. Pide lo mínimo: el radicado y cómo se entra al expediente.
 * Despacho, clase, partes, actuaciones y audiencias se consultan solos en CPNU, SAMAI y Publicaciones.
 */
function ModalProceso({ cerrar }: { cerrar: () => void }) {
  const { procesos, agregarProceso, irA } = useBandeja();
  const [rad, setRad] = useState("");
  const [acceso, setAcceso] = useState<Acceso | null>(null);
  const [enlace, setEnlace] = useState("");
  const [vence, setVence] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const digitos = rad.replace(/\D/g, "");
  const completo = digitos.length === 23;
  const info = completo ? leerRadicado(digitos) : null;
  const repetido = completo && procesos.some((p) => p.radicado === digitos);
  // Lo contencioso se consulta en SAMAI; lo demás, por enlace del despacho.
  const elegido: Acceso = acceso ?? (info?.contencioso ? "samai" : "enlace");
  const opciones: [Acceso, string, string][] = info?.contencioso
    ? [
        ["samai", "En SAMAI", "Lo consultas en la Ventanilla Virtual del Consejo de Estado"],
        ["enlace", "Enlace del despacho", "Me compartieron un enlace (OneDrive o SGDE)"],
        ["pendiente", "Aún no tengo acceso", "Se pedirá al despacho desde LitiGO"],
      ]
    : [
        ["enlace", "Enlace del despacho", "SGDE u OneDrive: pega el enlace que te llegó"],
        ["pendiente", "Aún no tengo acceso", "Se pedirá al despacho desde LitiGO"],
      ];

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!completo) return setError("El radicado debe tener 23 dígitos.");
    if (repetido) return setError("Ese proceso ya está en tu lista.");
    if (elegido === "enlace" && enlace.trim() && !/^https:\/\/\S+$/.test(enlace.trim())) return setError("El enlace debe empezar por https://");
    setError("");
    setEnviando(true);
    try {
      await agregarProceso(digitos, elegido === "enlace" && enlace.trim() ? { enlace: enlace.trim(), vence: vence || null } : undefined);
      cerrar();
      irA("procesos", { tipo: "proceso", id: digitos });
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  return (
    <Dialog.Root open onOpenChange={(o) => !o && cerrar()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/20 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-popover shadow-xl transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <form onSubmit={enviar} className="flex min-h-0 flex-col">
            <div className="flex items-start justify-between gap-4 border-b px-6 pt-5 pb-4">
              <div>
                <Dialog.Title className="text-base font-semibold">Agregar proceso</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">
                  Solo el radicado y cómo entras al expediente. Lo demás lo traemos de las fuentes oficiales.
                </Dialog.Description>
              </div>
              <Dialog.Close className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar">
                <X className="size-4" />
              </Dialog.Close>
            </div>

            <div className="space-y-5 overflow-y-auto px-6 py-5">
              <div className="space-y-1.5">
                <label htmlFor="proc-rad" className="text-sm font-medium">
                  Número de radicado
                </label>
                <Input
                  id="proc-rad"
                  autoFocus
                  inputMode="numeric"
                  placeholder="23 dígitos"
                  value={rad}
                  onChange={(e) => {
                    setRad(e.target.value);
                    setAcceso(null);
                  }}
                  className="h-10 font-mono"
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {completo ? formatoRadicado(digitos) : `${digitos.length} de 23 dígitos`}
                </p>
                {info && !repetido && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[info.contencioso ? "Contencioso administrativo" : "Jurisdicción ordinaria", info.corporacion, info.sede, `Año ${info.anio}`, info.instancia].map((x) => (
                      <span key={x} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                        {x}
                      </span>
                    ))}
                  </div>
                )}
                {repetido && <p className="text-sm text-destructive">Ese proceso ya está en tu lista.</p>}
              </div>

              {info && !repetido && (
                <fieldset className="space-y-1.5">
                  <legend className="text-sm font-medium">¿Cómo accedes al expediente?</legend>
                  <div className="grid gap-1.5">
                    {opciones.map(([v, t, d]) => (
                      <label
                        key={v}
                        className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ring ${elegido === v ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
                      >
                        <input type="radio" name="acceso" checked={elegido === v} onChange={() => setAcceso(v)} className="sr-only" />
                        <span className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${elegido === v ? "border-primary" : ""}`}>
                          {elegido === v && <span className="size-2 rounded-full bg-primary" />}
                        </span>
                        <span>
                          <span className="block text-sm font-medium">{t}</span>
                          <span className="block text-xs text-muted-foreground">{d}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {elegido === "enlace" && (
                    <div className="grid gap-2 pt-1.5 sm:grid-cols-[1fr_auto]">
                      <Input type="url" placeholder="https://…  (opcional)" value={enlace} onChange={(e) => setEnlace(e.target.value)} aria-label="Enlace del expediente" className="h-9" />
                      <input type="date" value={vence} onChange={(e) => setVence(e.target.value)} aria-label="Vence el (opcional)" title="Vence el (opcional)" className={campo} />
                      <p className="text-xs text-muted-foreground sm:col-span-2">Si el correo del despacho dice hasta cuándo sirve, pon la fecha y te avisamos antes de que venza. La clave no se guarda.</p>
                    </div>
                  )}
                </fieldset>
              )}
              {error && !repetido && <p className="text-sm text-destructive">{error}</p>}
            </div>

            <div className="flex items-center justify-between gap-2 border-t px-6 py-4">
              <p className="text-xs text-muted-foreground">Se revisa en CPNU, SAMAI y Publicaciones.</p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={cerrar}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={enviando || !completo || repetido}>
                  {enviando && <Loader2 className="animate-spin" />} {enviando ? "Agregando…" : "Agregar"}
                </Button>
              </div>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function FormSolicitud({ cerrar }: { cerrar: () => void }) {
  const { agregarSolicitud, procesos, irA } = useBandeja();
  const [procesoId, setProcesoId] = useState<string | null>(null);
  const [asunto, setAsunto] = useState("");
  const [etapa, setEtapa] = useState(0);
  const [fecha, setFecha] = useState(hoyISO());
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const p = procesos.find((x) => x.id === procesoId);
    if (!p) return setError("Elige uno de tus procesos.");
    if (!asunto.trim()) return setError("Escribe qué radicaste.");
    setError("");
    setEnviando(true);
    try {
      await agregarSolicitud({ radicado: p.radicado, asunto, etapa: CLAVE_ETAPA[etapa], fecha });
      cerrar();
      irA("solicitudes");
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  return (
    <ModalFormulario
      titulo="Registrar memorial"
      descripcion="Para un memorial que radicaste en ventanilla o de forma presencial y ninguna fuente reportó."
      accion="Registrar memorial"
      enviando={enviando}
      error={error}
      onSubmit={enviar}
      cerrar={cerrar}
    >
      <SelectorProceso id="sol-proceso" valor={procesoId} onCambiar={setProcesoId} />
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="sol-asunto">
          Qué radicaste
        </label>
        <input id="sol-asunto" placeholder="Ej.: Memorial de pruebas" maxLength={120} value={asunto} onChange={(e) => setAsunto(e.target.value)} className={campoModal} />
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">En qué etapa va</legend>
        <div className="grid grid-cols-5 gap-1.5">
          {ETAPAS.map((n, i) => (
            <label
              key={n}
              className={`flex cursor-pointer flex-col items-center gap-1 rounded-md border px-1 py-2 text-center has-focus-visible:ring-2 has-focus-visible:ring-ring ${etapa === i ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}
            >
              <input type="radio" name="etapa" checked={etapa === i} onChange={() => setEtapa(i)} className="sr-only" />
              <span className={`flex size-5 items-center justify-center rounded-full text-[10px] font-semibold text-white ${i <= etapa ? COLOR_ETAPA[i].punto : "bg-muted-foreground/30"}`}>{i + 1}</span>
              <span className={`text-[11px] leading-tight ${etapa === i ? "font-medium text-foreground" : "text-muted-foreground"}`}>{n}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="sol-fecha">
          Fecha de radicación
        </label>
        <input id="sol-fecha" type="date" max={hoyISO()} value={fecha} onChange={(e) => setFecha(e.target.value)} className={campoModal} />
      </div>
    </ModalFormulario>
  );
}

const TIPOS_AUDIENCIA = [
  "Audiencia inicial",
  "Audiencia de pruebas",
  "Audiencia de instrucción y juzgamiento",
  "Audiencia de conciliación",
  "Audiencia de alegaciones y juzgamiento",
  "Audiencia de medida cautelar",
];

/** Audiencia que llegó por otro medio (llamada, citación física, otro correo): queda en la agenda. */
function FormAudiencia({ cerrar }: { cerrar: () => void }) {
  const { procesos, agregarAudiencia, irA } = useBandeja();
  const [procesoId, setProcesoId] = useState<string | null>(null);
  const [tipo, setTipo] = useState("");
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState("09:00");
  const [modalidad, setModalidad] = useState<"virtual" | "presencial">("virtual");
  const [lugar, setLugar] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    const p = procesos.find((x) => x.id === procesoId);
    if (!p) return setError("Elige uno de tus procesos.");
    if (!tipo.trim()) return setError("Escribe qué audiencia es.");
    if (!fecha) return setError("Elige la fecha.");
    if (modalidad === "virtual" && lugar.trim() && !/^https:\/\/\S+$/.test(lugar.trim())) return setError("El enlace de la sala debe empezar por https://");
    setError("");
    setEnviando(true);
    try {
      const id = await agregarAudiencia({ radicado: p.radicado, tipo, fecha, hora, modalidad, lugar });
      cerrar();
      irA("agenda", { tipo: "audiencia", id });
    } catch (err) {
      setError((err as Error).message);
    }
    setEnviando(false);
  }

  return (
    <ModalFormulario
      titulo="Agregar a la agenda"
      descripcion="Para una audiencia que te citaron por teléfono, en físico o por un correo que no es el inscrito."
      accion="Agregar a la agenda"
      enviando={enviando}
      error={error}
      onSubmit={enviar}
      cerrar={cerrar}
    >
      <SelectorProceso id="aud-proceso" valor={procesoId} onCambiar={setProcesoId} />
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="aud-tipo">
          Audiencia
        </label>
        <input id="aud-tipo" list="tipos-audiencia" placeholder="Ej.: Audiencia inicial" maxLength={120} value={tipo} onChange={(e) => setTipo(e.target.value)} className={campoModal} />
        <datalist id="tipos-audiencia">
          {TIPOS_AUDIENCIA.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="aud-fecha">
            Fecha
          </label>
          <input id="aud-fecha" type="date" min={hoyISO()} value={fecha} onChange={(e) => setFecha(e.target.value)} className={campoModal} />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="aud-hora">
            Hora
          </label>
          <input id="aud-hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={campoModal} />
        </div>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Modalidad</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["virtual", "Virtual", Video],
              ["presencial", "Presencial", MapPin],
            ] as const
          ).map(([v, t, Icono]) => (
            <label
              key={v}
              className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring ${modalidad === v ? "border-primary bg-primary/5 font-medium text-primary" : "text-muted-foreground hover:bg-muted/50"}`}
            >
              <input type="radio" name="modalidad" value={v} checked={modalidad === v} onChange={() => setModalidad(v)} className="sr-only" />
              <Icono className="size-4" /> {t}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="aud-lugar">
          {modalidad === "virtual" ? "Enlace de la sala" : "Sala o dirección"} <span className="font-normal text-muted-foreground">(opcional)</span>
        </label>
        <input
          id="aud-lugar"
          type={modalidad === "virtual" ? "url" : "text"}
          placeholder={modalidad === "virtual" ? "https://…" : "Ej.: Sala 3, piso 5, Palacio de Justicia"}
          maxLength={300}
          value={lugar}
          onChange={(e) => setLugar(e.target.value)}
          className={campoModal}
        />
      </div>
    </ModalFormulario>
  );
}
