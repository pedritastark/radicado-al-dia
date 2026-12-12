"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Check, Info, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { FuentesConectadas } from "@/components/login/fuentes-conectadas";
import { PROCESOS, USUARIO } from "@/lib/data";
import { marca } from "@/lib/fuentes";

// No esperamos la revisión de las fuentes (puede tardar minutos): se muestra lo guardado
// y la bandeja se actualiza sola mientras termina.
const PASOS = [
  "Correo verificado en el Registro Nacional de Abogados",
  `${PROCESOS.length} procesos guardados cargados`,
];

export default function LoginPage() {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState("");
  const [paso, setPaso] = useState(-1);

  useEffect(() => {
    if (paso < 0) return;
    if (paso >= PASOS.length) {
      const t = setTimeout(() => router.push("/bandeja"), 350);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setPaso((p) => p + 1), 350);
    return () => clearTimeout(t);
  }, [paso, router]);

  function ingresar(e?: React.FormEvent) {
    e?.preventDefault();
    const valor = correo.trim() || USUARIO.correo;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) {
      setError("Escribe un correo válido.");
      return;
    }
    setError("");
    setCorreo(valor);
    setPaso(0);
  }

  const conectando = paso >= 0;

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-2">
      {/* Mitad izquierda: imagen y mensaje (solo en pantallas grandes) */}
      <aside className="relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:p-12">
        <Image src="/login-justicia.jpg" alt="" fill priority sizes="50vw" className="object-cover" />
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
        <h1 className={`${marca.className} text-4xl font-semibold tracking-tight text-primary sm:text-5xl`}>
          Radicado Al Día
        </h1>
        <div className="mx-auto mt-4 h-px w-12 bg-primary/30" />
      </header>
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          {!conectando ? (
            <>
              <h2 className="text-2xl font-semibold tracking-tight">Ingresa a tus procesos</h2>
              <form onSubmit={ingresar} className="mt-8 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-start gap-1.5">
                    <Label htmlFor="correo">Correo inscrito en el Registro Nacional de Abogados</Label>
                    <Tooltip>
                      <TooltipTrigger
                        type="button"
                        aria-label="Más información sobre el correo inscrito"
                        className="rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Info className="mt-0.5 size-3.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-64 leading-relaxed">
                        Usa el correo inscrito en el Registro Nacional de Abogados. Es el mismo al que
                        los despachos te comparten los expedientes.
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
                  {error && <p className="text-xs text-destructive">{error}</p>}
                </div>
                <Button type="submit" className="h-10 w-full">
                  Continuar
                </Button>
              </form>

              <div className="mt-10 flex gap-3 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
                <Lock className="mt-0.5 size-3.5 shrink-0" />
                <p>
                  Solo leemos los correos enviados por despachos judiciales y guardamos sus metadatos:
                  radicado, despacho, enlace y fechas. El contenido de tus expedientes permanece en la
                  fuente oficial.
                </p>
              </div>
            </>
          ) : (
            <div aria-live="polite">
              <h2 className="text-2xl font-semibold tracking-tight">Abriendo tu bandeja</h2>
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
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      <footer className="px-6 py-4 text-xs text-muted-foreground lg:px-12">
        Prototipo · GovTech Hackathon 2026 · Datos simulados
      </footer>
      </section>
    </main>
  );
}
