"use client";

import { useEffect, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { FaMicrosoft } from "react-icons/fa";
import { buttonVariants } from "@/components/ui/button";
import { getCapacidades, urlIngresoProveedor } from "@/lib/api";

// Lo que vuelve del backend en ?error= tras intentar con Google o Microsoft, en lenguaje claro.
const ERRORES: Record<string, string> = {
  cancelado: "Cancelaste el ingreso. Puedes intentarlo de nuevo o entrar con tu correo.",
  vencido: "El ingreso tardó demasiado o el enlace ya se había usado. Inténtalo de nuevo.",
  correo_no_verificado:
    "Tu cuenta no tiene un correo verificado. Verifícalo con tu proveedor o entra con tu correo.",
  sin_correo: "Tu cuenta no tiene un correo asociado. Entra con otra cuenta o con tu correo.",
  proveedor: "No pudimos completar el ingreso con tu cuenta. Inténtalo de nuevo.",
};

/** Botones "Continuar con Google / Microsoft". Solo aparecen los que el servidor tiene configurados. */
export function IngresoProveedores() {
  const [activos, setActivos] = useState<{ google: boolean; microsoft: boolean }>({ google: false, microsoft: false });
  const [error, setError] = useState("");

  useEffect(() => {
    getCapacidades().then(({ google, microsoft }) => setActivos({ google, microsoft }));
    const q = new URLSearchParams(window.location.search);
    const codigo = q.get("error");
    if (codigo === null) return;
    q.delete("error");
    const resto = q.toString();
    history.replaceState(null, "", window.location.pathname + (resto ? `?${resto}` : ""));
    Promise.resolve().then(() => setError(Object.hasOwn(ERRORES, codigo) ? ERRORES[codigo] : ERRORES.proveedor));
  }, []);

  const proveedores = [
    activos.google && { id: "google" as const, nombre: "Google", icono: <FcGoogle className="size-4.5" /> },
    activos.microsoft && {
      id: "microsoft" as const,
      nombre: "Microsoft",
      icono: <FaMicrosoft className="size-4 text-[#00a4ef]" />,
    },
  ].filter((p) => !!p);

  if (!proveedores.length) {
    // Si el servidor dejó de ofrecerlos, el error igual se explica.
    return error ? (
      <p role="alert" className="mt-6 text-xs text-destructive">
        {error}
      </p>
    ) : null;
  }

  return (
    <div className="mt-8">
      <div className="space-y-3">
        {proveedores.map((p) => (
          <a
            key={p.id}
            href={urlIngresoProveedor(p.id)}
            className={buttonVariants({ variant: "outline", className: "h-10 w-full gap-2.5" })}
          >
            {p.icono}
            Continuar con {p.nombre}
          </a>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-destructive">
          {error}
        </p>
      )}
      <div className="mt-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />o con tu correo
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
