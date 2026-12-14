"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Check, Info, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { FuentesConectadas } from "@/components/login/fuentes-conectadas";
import { getBandeja, ingresar as iniciarSesion, tomarSesionDelProveedor } from "@/lib/api";
import { Logo } from "@/components/logo";
import { ConsultaRadicado } from "@/components/login/consulta-radicado";
import { IngresoProveedores } from "@/components/login/ingreso-proveedores";

// No esperamos la revisión de las fuentes (puede tardar minutos): se muestra lo guardado
// y la bandeja se actualiza sola mientras termina.
const PASOS = ["Ingreso con tu correo", "Procesos guardados"];

export default function LoginPage() {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState("");
  const [paso, setPaso] = useState(-1);

  const [procesos, setProcesos] = useState<number | null>(null);
  // Dos públicos en la misma mitad derecha: abogados (ingreso) y personas (consulta por radicado, sin sesión).
  const [vista, setVista] = useState<"abogados" | "personas">("abogados");
  const [radicadoInicial, setRadicadoInicial] = useState<string>();

  // De vuelta del ingreso con Google o Microsoft: la sesión llega en el fragmento (#sesion=…).
  useEffect(() => {
    const destino = tomarSesionDelProveedor();
    if (!destino) return;
    Promise.resolve().then(() => setPaso(1));
    router.replace(destino);
  }, [router]);

  // Enlaces directos: /?r=<radicado> o /?vista=personas (y /consulta, que redirige aquí).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.get("r") && q.get("vista") !== "personas") return;
    Promise.resolve().then(() => {
      setVista("personas");
      setRadicadoInicial(q.get("r") ?? undefined);
    });
  }, []);

  async function ingresar(e: React.FormEvent) {
    e.preventDefault();
    const valor = correo.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) {
      setError("Escribe un correo válido.");
      return;
    }
    setError("");
    setCorreo(valor);
    setPaso(0);
    try {
      await iniciarSesion(valor);
      setPaso(1);
      setProcesos((await getBandeja()).procesos.length);
      setPaso(2);
      router.push("/bandeja");
    } catch (err) {
      setPaso(-1);
      setError((err as Error).message);
    }
  }

  const conectando = paso >= 0;

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Mitad izquierda: imagen y mensaje (solo en pantallas grandes) */}
      {/* Queda fija: si la consulta crece, solo se desplaza la mitad derecha. */}
      <aside className="relative hidden overflow-hidden text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:p-12">
        <Image
          src="/login-justicia.jpg"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-[#0c1a30]/88" />
        <div className="relative flex flex-1 flex-col items-center justify-center py-10 text-center">
          <div className="w-full">
            <FuentesConectadas />
          </div>
        </div>
      </aside>

      {/* Mitad derecha: formulario */}
      <section className="flex min-h-screen flex-col">
        <header className="px-6 pt-16 text-center lg:pt-20">
          <h1 className="text-primary" aria-label="LitiGO">
            <Logo tamano="lg" />
          </h1>
          <div className="mx-auto mt-4 h-px w-12 bg-primary/30" />
          {!conectando && (
            <div
              role="tablist"
              aria-label="¿Quién eres?"
              className="mx-auto mt-8 inline-flex rounded-lg bg-muted p-1 text-sm"
            >
              {(
                [
                  ["abogados", "Abogados"],
                  ["personas", "Personas"],
                ] as const
              ).map(([id, nombre]) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={vista === id}
                  onClick={() => {
                    setVista(id);
                    history.replaceState(
                      null,
                      "",
                      id === "personas" ? "/?vista=personas" : "/",
                    );
                  }}
                  className={`rounded-md px-5 py-1.5 font-medium transition-colors ${
                    vista === id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {nombre}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="w-full max-w-md">
            {!conectando && vista === "personas" ? (
              <ConsultaRadicado
                radicadoInicial={radicadoInicial}
                onSoyAbogado={() => {
                  setVista("abogados");
                  history.replaceState(null, "", "/");
                }}
              />
            ) : !conectando ? (
              <>
                <h2 className="text-2xl font-semibold tracking-tight">
                  Ingresa a tus procesos
                </h2>
                <IngresoProveedores />
                <form onSubmit={ingresar} className="mt-8 space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-start gap-1.5">
                      <Label htmlFor="correo">
                        Correo inscrito en el Registro Nacional de Abogados
                      </Label>
                      <Tooltip>
                        <TooltipTrigger
                          type="button"
                          aria-label="Más información sobre el correo inscrito"
                          className="rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Info className="mt-0.5 size-3.5" />
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          className="max-w-64 leading-relaxed"
                        >
                          Usa el correo inscrito en el Registro Nacional de
                          Abogados. Es el mismo al que los despachos te
                          comparten los expedientes.
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <Input
                      id="correo"
                      type="email"
                      autoComplete="email"
                      placeholder="nombre@correo.com"
                      value={correo}
                      onChange={(e) => setCorreo(e.target.value)}
                      aria-invalid={!!error}
                      className="h-10"
                    />
                    {error && (
                      <p className="text-xs text-destructive">{error}</p>
                    )}
                  </div>
                  <Button type="submit" className="h-10 w-full">
                    Continuar
                  </Button>
                </form>

                {process.env.NEXT_PUBLIC_DEMO_JURADO === "1" && (
                  <p className="mt-4 rounded-md bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Demo para el jurado:
                    </span>{" "}
                    entra con tu propio correo. Tu cuenta se crea con 22
                    procesos de ejemplo y puedes agregar hasta 5 radicados
                    reales, que se consultan en vivo en las fuentes oficiales.
                  </p>
                )}

                <div className="mt-10 flex gap-3 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
                  <Lock className="mt-0.5 size-3.5 shrink-0" />
                  <p>
                    Solo leemos los correos enviados por despachos judiciales y
                    guardamos sus metadatos: radicado, despacho, enlace y
                    fechas. El contenido de tus expedientes permanece en la
                    fuente oficial.
                  </p>
                </div>
              </>
            ) : (
              <div aria-live="polite">
                <h2 className="text-2xl font-semibold tracking-tight">
                  Abriendo tu bandeja
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">{correo}</p>
                <ul className="mt-8 space-y-3">
                  {PASOS.map((texto, i) => {
                    const listo = paso > i;
                    const activo = paso === i;
                    return (
                      <li
                        key={texto}
                        className={`flex items-start gap-3 text-sm transition-opacity ${
                          listo || activo ? "opacity-100" : "opacity-35"
                        }`}
                      >
                        <span className="mt-0.5 flex size-4 items-center justify-center">
                          {listo ? (
                            <Check className="size-4 text-primary" />
                          ) : activo ? (
                            <Loader2 className="size-4 animate-spin text-muted-foreground" />
                          ) : (
                            <span className="size-1.5 rounded-full bg-muted-foreground/50" />
                          )}
                        </span>
                        {texto}
                        {i === 1 && procesos !== null && `: ${procesos}`}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>

        <footer className="px-6 py-4 text-xs text-muted-foreground lg:px-12">
          Prototipo · GovTech Hackathon 2026
        </footer>
      </section>
    </main>
  );
}
