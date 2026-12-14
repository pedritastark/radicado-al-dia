import { diaMes, fechaLarga, type Novedad } from "@/lib/data";

/**
 * Una línea para las decisiones: "Notificado en el estado del 5 dic · Ver providencia (PDF)".
 * Los dos enlaces van a la fuente oficial (Publicaciones Procesales o la CPNU). Nunca el nombre del archivo:
 * puede traer nombres de personas.
 */
export function LineaNotificacion({ n }: { n: Novedad }) {
  const e = n.estadoNotificacion;
  const p = n.providencia;
  if (!e && !p) return null;
  const fuente = (f: "publicaciones" | "cpnu") => (f === "cpnu" ? "CPNU" : "Publicaciones Procesales");
  return (
    <p className="text-sm text-muted-foreground">
      {e && (
        <a
          href={e.enlace}
          target="_blank"
          rel="noreferrer"
          className="underline-offset-2 hover:text-foreground hover:underline"
          title={e.numero ? `Estado No. ${e.numero} del ${fechaLarga(e.fecha, false)}` : `Buscar el estado del ${fechaLarga(e.fecha, false)} en la fuente oficial`}
        >
          Notificado en el estado del {diaMes(e.fecha)}
        </a>
      )}
      {e && p && <span aria-hidden> · </span>}
      {p && (
        <a
          href={p.enlace}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-primary underline-offset-2 hover:underline"
          title={`Providencia del ${fechaLarga(p.fecha, false)}, en ${fuente(p.fuente)}`}
        >
          Ver providencia (PDF)
        </a>
      )}
    </p>
  );
}
