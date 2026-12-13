"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  Mail,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { consultaPublica, type ConsultaPublica } from "@/lib/api";
import { formatoRadicado } from "@/lib/data";

const fecha = (d?: string | null) =>
  d
    ? new Date(`${d}T12:00:00-05:00`).toLocaleDateString("es-CO", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "America/Bogota",
      })
    : null;

/**
 * Consulta pública por radicado, sin iniciar sesión (pestaña "Personas" del ingreso):
 * dónde encontrar todo lo oficial de un proceso. Solo enlaces a las fuentes oficiales y lo básico
 * que publica la CPNU. Respeta la reserva y no guarda nada.
 */
export function ConsultaRadicado({
  radicadoInicial,
  onSoyAbogado,
}: {
  radicadoInicial?: string;
  onSoyAbogado: () => void;
}) {
  const [texto, setTexto] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [r, setR] = useState<ConsultaPublica | null>(null);
  const [copiado, setCopiado] = useState(false);

  async function consultar(valor: string) {
    const digitos = valor.replace(/\D/g, "");
    if (digitos.length !== 23) {
      setError(`El radicado tiene 23 dígitos (escribiste ${digitos.length}).`);
      setR(null);
      return;
    }
    setError("");
    setCargando(true);
    try {
      setR(await consultaPublica(digitos));
      history.replaceState(null, "", `/?r=${digitos}`);
    } catch (e) {
      setR(null);
      setError((e as Error).message);
    }
    setCargando(false);
  }

  // Enlace directo: /?r=<radicado>
  useEffect(() => {
    const inicial = radicadoInicial?.replace(/\D/g, "");
    if (inicial?.length !== 23) return;
    consultaPublica(inicial)
      .then((res) => {
        setTexto(formatoRadicado(res.radicado));
        setR(res);
      })
      .catch((e: Error) => setError(e.message));
  }, [radicadoInicial]);

  const copiar = () => {
    if (!r) return;
    navigator.clipboard?.writeText(r.radicado);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  };

  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight">
        ¿Dónde está mi proceso?
      </h2>
      <form
        className="mt-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          consultar(texto);
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="radicado">Número de radicado (23 dígitos)</Label>
          <Input
            id="radicado"
            inputMode="numeric"
            autoComplete="off"
            placeholder="76001-40-03-032-2022-00372-00"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-invalid={!!error}
            className="h-10 font-mono"
          />
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" className="h-10 w-full" disabled={cargando}>
          {cargando ? <Loader2 className="animate-spin" /> : <Search />}{" "}
          Consultar
        </Button>
      </form>

      {r && (
        <section aria-live="polite" className="mt-8 space-y-4">
          {/* El proceso */}
          <div className="rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">
                {formatoRadicado(r.radicado)}
              </span>
              <button
                type="button"
                onClick={copiar}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted"
              >
                {copiado ? (
                  <Check className="size-3.5" />
                ) : (
                  <Copy className="size-3.5" />
                )}{" "}
                {copiado ? "Copiado" : "Copiar"}
              </button>
            </div>

            {r.reservado ? (
              <p className="mt-3 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                <Lock className="mt-0.5 size-4 shrink-0" />
                Proceso con reserva: no se muestran sus datos. Solo las partes y
                sus apoderados pueden consultarlo ante el despacho.
              </p>
            ) : (
              <>
                <h3 className="mt-2 font-semibold">
                  {r.cpnu?.despacho ??
                    `Despacho ${r.codigoDespacho} (según el radicado)`}
                </h3>
                <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                  <Dato titulo="Jurisdicción">{r.jurisdiccion}</Dato>
                  {r.cpnu?.clase && (
                    <Dato titulo="Clase de proceso">{r.cpnu.clase}</Dato>
                  )}
                  {(r.despacho?.ciudad || r.cpnu?.departamento) && (
                    <Dato titulo="Ciudad">
                      {[r.despacho?.ciudad, r.cpnu?.departamento]
                        .filter(Boolean)
                        .join(" · ")}
                    </Dato>
                  )}
                  {r.cpnu?.fechaRadicacion && (
                    <Dato titulo="Radicado el">
                      {fecha(r.cpnu.fechaRadicacion)}
                    </Dato>
                  )}
                  {r.cpnu?.ultimaActuacion && (
                    <Dato titulo="Última actuación registrada">
                      {fecha(r.cpnu.ultimaActuacion)}
                    </Dato>
                  )}
                  <Dato titulo="Instancia">
                    {r.instancia === "00"
                      ? "Primera instancia"
                      : `Código ${r.instancia}`}
                  </Dato>
                </dl>
                {r.cpnu && !r.cpnu.encontrado && (
                  <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
                    <Info className="mt-0.5 size-4 shrink-0" />
                    La CPNU no tiene este radicado. Puede estar en otro sistema
                    (por ejemplo, SAMAI) o el número puede tener un error.
                  </p>
                )}
                {r.cpnuError && (
                  <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                    {r.cpnuError}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Dónde consultarlo */}
          <div className="rounded-lg border">
            <h3 className="border-b px-4 py-2.5 text-sm font-semibold">
              Dónde consultarlo
            </h3>
            <ul className="divide-y">
              {r.enlaces.map((e) => (
                <li key={e.fuente} className="space-y-2 px-4 py-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {e.fuente}
                    </p>
                    <p className="text-sm font-medium">{e.titulo}</p>
                    <p className="text-xs text-muted-foreground">{e.detalle}</p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={e.url}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ size: "sm" })}
                    >
                      <ExternalLink /> Abrir
                    </a>
                    {e.copiarRadicado && (
                      <Button variant="outline" size="sm" onClick={copiar}>
                        {copiado ? <Check /> : <Copy />} Copiar radicado
                      </Button>
                    )}
                  </div>
                </li>
              ))}
              {r.despacho && (
                <li className="space-y-2 px-4 py-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Correo del despacho
                    </p>
                    <p className="break-all text-sm font-medium">
                      {r.despacho.correo}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Del directorio oficial de la Rama Judicial. Es el canal
                      para pedir acceso al expediente electrónico.
                    </p>
                  </div>
                  <a
                    href={`mailto:${r.despacho.correo}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    <Mail /> Escribir
                  </a>
                </li>
              )}
            </ul>
          </div>

          {/* Invitación */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm">
            <p>
              <span className="font-semibold">
                ¿Eres el abogado de este proceso?
              </span>{" "}
              En LitiGO te avisamos cuando cambie, reunimos los enlaces de tus
              expedientes y te decimos qué se va a vencer.
            </p>
            <Button size="sm" className="mt-3" onClick={onSoyAbogado}>
              Ingresar como abogado <ArrowRight />
            </Button>
          </div>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            {r.aviso} No guardamos tu consulta.
          </p>
        </section>
      )}

      {!r && (
        <div className="mt-10 flex gap-3 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          <p>
            Mostramos solo información pública de las fuentes oficiales (CPNU,
            SAMAI y Publicaciones Procesales) y respetamos los procesos con
            reserva.
          </p>
        </div>
      )}
    </>
  );
}

function Dato({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}
