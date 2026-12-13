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

  // Formulario compacto en una fila cuando ya hay resultado, para que todo quepa sin desplazarse.
  const enFila = Boolean(r);
  const dias = (d?: string | null) => (d ? fecha(d) : null);

  return (
    <>
      <h2 className="text-2xl font-semibold tracking-tight">
        ¿Dónde está mi proceso?
      </h2>
      <form
        className={enFila ? "mt-5" : "mt-8 space-y-4"}
        onSubmit={(e) => {
          e.preventDefault();
          consultar(texto);
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="radicado" className={enFila ? "sr-only" : ""}>
            Número de radicado (23 dígitos)
          </Label>
          <div className={enFila ? "flex gap-2" : ""}>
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
            {enFila && (
              <Button
                type="submit"
                className="h-10 shrink-0"
                disabled={cargando}
                aria-label="Consultar"
              >
                {cargando ? <Loader2 className="animate-spin" /> : <Search />}
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        {!enFila && (
          <Button type="submit" className="h-10 w-full" disabled={cargando}>
            {cargando ? <Loader2 className="animate-spin" /> : <Search />}{" "}
            Consultar
          </Button>
        )}
      </form>

      {r && (
        <section aria-live="polite" className="mt-5 space-y-3">
          {/* El proceso, en resumen */}
          <div className="rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted-foreground">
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
              <p className="mt-2 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <Lock className="mt-0.5 size-4 shrink-0" />
                Proceso con reserva: no se muestran sus datos.
              </p>
            ) : (
              <>
                <h3 className="mt-1 font-semibold leading-snug">
                  {r.cpnu?.despacho ?? `Despacho ${r.codigoDespacho}`}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[
                    r.jurisdiccion,
                    r.cpnu?.clase,
                    r.despacho?.ciudad ?? r.cpnu?.departamento,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.cpnu?.ultimaActuacion && (
                  <p className="mt-2 text-sm">
                    Última actuación:{" "}
                    <span className="font-medium">
                      {dias(r.cpnu.ultimaActuacion)}
                    </span>
                  </p>
                )}
                {r.cpnu && !r.cpnu.encontrado && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Info className="mt-0.5 size-3.5 shrink-0" /> La CPNU no
                    tiene este radicado; revísalo en las fuentes de abajo.
                  </p>
                )}
                {r.cpnuError && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />{" "}
                    {r.cpnuError}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Dónde consultarlo: una fila de botones */}
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Dónde consultarlo
            </p>
            <div className="flex flex-wrap gap-2">
              {r.enlaces.map((e) => (
                <a
                  key={e.fuente}
                  href={e.url}
                  target="_blank"
                  rel="noreferrer"
                  title={e.detalle}
                  onClick={e.copiarRadicado ? copiar : undefined}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <ExternalLink />{" "}
                  {e.fuente === "Publicaciones Procesales"
                    ? "Publicaciones"
                    : e.fuente}
                </a>
              ))}
              {r.despacho && (
                <a
                  href={`mailto:${r.despacho.correo}`}
                  title={`${r.despacho.correo}: canal para pedir acceso al expediente`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Mail /> Correo del despacho
                </a>
              )}
            </div>
            {r.enlaces.some((e) => e.copiarRadicado) && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                Al abrir la CPNU copiamos el radicado: pégalo en la búsqueda.
              </p>
            )}
          </div>

          <p className="text-sm">
            <span className="text-muted-foreground">¿Eres el abogado?</span>{" "}
            <button
              type="button"
              onClick={onSoyAbogado}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              Síguelo en LitiGO <ArrowRight className="size-3.5" />
            </button>
          </p>
          <p className="text-xs text-muted-foreground">
            Información pública e informativa: no reemplaza la notificación
            judicial.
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
