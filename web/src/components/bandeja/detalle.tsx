"use client";

import { COLOR_ETAPA } from "@/lib/etapas";
import { ubicacion } from "@/lib/ubicacion";
import { useState } from "react";
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Info,
  Mail,
  ShieldAlert,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  AUDIENCIAS,
  ETAPAS,
  NOVEDADES,
  SOLICITUDES,
  USUARIO,
  canalAcceso,
  diaMes,
  tieneEtapas,
  diasHasta,
  fechaLarga,
  formatoRadicado,
  hora,
  textoAcceso,
  type Novedad,
  type Proceso,
} from "@/lib/data";
import { IndicadorAcceso, useBandeja } from "./estado";
import { LineaDeTiempo } from "./linea-tiempo";

const URL_FUENTE: Record<string, string> = {
  SAMAI: "https://samai.consejodeestado.gov.co/",
  CPNU: "https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion",
  "Publicaciones Procesales":
    "https://publicacionesprocesales.ramajudicial.gov.co/",
};

export function Detalle() {
  const { seleccion, procesos } = useBandeja();
  if (!seleccion) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center text-sm text-muted-foreground">
        <FolderOpen className="size-6 text-muted-foreground/60" />
        Selecciona un elemento para ver el detalle.
      </div>
    );
  }
  const buscar = (id: string) => procesos.find((p) => p.id === id)!;

  if (seleccion.tipo === "novedad") {
    const n = NOVEDADES.find((x) => x.id === seleccion.id)!;
    const p = buscar(n.procesoId);
    return (
      <Marco eyebrow={`Novedad · ${n.fuente}`} titulo={`${n.tipo} del ${diaMes(n.fecha)}`} proceso={p}>
        <CuerpoNovedad n={n} />
      </Marco>
    );
  }

  if (seleccion.tipo === "proceso") {
    const p = buscar(seleccion.id);
    return (
      <Marco
        eyebrow={`Proceso · ${p.jurisdiccion}`}
        titulo={p.reserva ? "Proceso con reserva" : p.clase}
        proceso={p}
        acciones={<BotonFuente fuente={p.fuente} />}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Cuadro titulo="Datos del proceso">
            <FilaC k="Jurisdicción">{p.jurisdiccion}</FilaC>
            <FilaC k="Clase">{p.reserva ? "Reservado" : p.clase}</FilaC>
            <FilaC k="Municipio / Sede">
              {ubicacion(p).municipio} <span className="text-muted-foreground">· {ubicacion(p).departamento}</span>
            </FilaC>
            <FilaC k="Circuito">{ubicacion(p).circuito}</FilaC>
            <FilaC k="Distrito">{ubicacion(p).distrito}</FilaC>
            <FilaC k="Novedades desde">{p.fuente}</FilaC>
          </Cuadro>
          <Cuadro titulo="Despacho y representación">
            <FilaC k="Despacho">{p.despacho}</FilaC>
            <FilaC k="Correo">
              <span className="break-all">{p.correoDespacho}</span>
            </FilaC>
            <FilaC k="Apoderada">
              {USUARIO.nombre} <span className="text-muted-foreground">· {USUARIO.tarjeta}</span>
            </FilaC>
            {p.reserva && (
              <p className="flex items-start gap-2 py-1.5 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" /> Proceso con reserva.
              </p>
            )}
          </Cuadro>
        </div>
        <Acceso key={p.id} proceso={p} />
        <LineaDeTiempo proceso={p} />
      </Marco>
    );
  }

  if (seleccion.tipo === "solicitud") {
    const s = SOLICITUDES.find((x) => x.id === seleccion.id)!;
    const p = buscar(s.procesoId);
    return (
      <Marco
        eyebrow="Solicitud · Memorial"
        titulo={s.asunto}
        proceso={p}
        acciones={<BotonFuente fuente={p.fuente} />}
      >
        {!tieneEtapas(s) ? (
          <section>
            <TituloSeccion>Estado del trámite</TituloSeccion>
            <p className="mt-3 text-sm">
              Radicado el <span className="first-letter:uppercase">{fechaLarga(s.historial[0], false)}</span> por {s.canal.toLowerCase()}.
            </p>
            <Nota>
              Las etapas (recibida, incorporada, en revisión, tramitada) solo se conocen en los procesos de SAMAI. Para este proceso consulta el estado en la fuente.
            </Nota>
          </section>
        ) : (
        <section>
          <TituloSeccion>Estado del trámite</TituloSeccion>
          <ol className="mt-3">
            {ETAPAS.map((etapa, i) => {
              const hecha = i <= s.etapa;
              const actual = i === s.etapa;
              return (
                <li key={etapa} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < ETAPAS.length - 1 && (
                    <span
                      className={`absolute top-5 left-[9px] h-[calc(100%-12px)] w-0.5 -translate-x-px ${i < s.etapa ? COLOR_ETAPA[i + 1].punto : "bg-border"}`}
                    />
                  )}
                  <span
                    className={`relative z-10 mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-full border ${
                      hecha
                        ? `border-transparent ${COLOR_ETAPA[i].punto} text-white`
                        : "border-border bg-background"
                    }`}
                  >
                    {hecha && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <div className="flex flex-1 items-baseline justify-between gap-4">
                    <span
                      className={`text-sm ${actual ? "font-semibold" : hecha ? "" : "text-muted-foreground"}`}
                    >
                      {etapa}
                      {actual && i < ETAPAS.length - 1 && (
                        <span className="ml-2 font-normal text-muted-foreground">
                          · etapa actual
                        </span>
                      )}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {s.historial[i]
                        ? fechaLarga(s.historial[i])
                        : "Pendiente"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
        )}
        <Datos filas={[["Radicada por", s.canal]]} proceso={p} />
        <Nota>
          La etapa se actualiza con lo que el despacho registra en{" "}
          {s.canal === "Correo del despacho" ? "la CPNU" : "SAMAI"}. Es
          informativa y no modifica términos.
        </Nota>
      </Marco>
    );
  }

  const a = AUDIENCIAS.find((x) => x.id === seleccion.id)!;
  const p = buscar(a.procesoId);
  const dias = diasHasta(a.fecha);
  return (
    <Marco
      eyebrow={`Audiencia · ${a.modalidad}`}
      titulo={a.tipo}
      proceso={p}
      acciones={
        <Button
          variant="outline"
          size="sm"
          onClick={() => descargarIcs(a.tipo, a.fecha, p)}
        >
          <CalendarPlus /> Agregar a mi calendario
        </Button>
      }
    >
      <div>
        <p className="text-xl font-semibold tracking-tight first-letter:uppercase">
          {fechaLarga(a.fecha, false)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {hora(a.fecha)} ·{" "}
          {dias === 0 ? "hoy" : dias === 1 ? "mañana" : `en ${dias} días`}
        </p>
      </div>
      <Datos
        filas={[
          ["Modalidad", a.modalidad],
          ["Lugar o enlace", a.lugar],
          ["Fuente", a.fuente],
        ]}
        proceso={p}
      />
      <Acceso key={p.id} proceso={p} />
    </Marco>
  );
}

function Marco({
  eyebrow,
  titulo,
  proceso,
  acciones,
  children,
}: {
  eyebrow: string;
  titulo: string;
  proceso: Proceso;
  acciones?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { seleccionar } = useBandeja();
  const [copiado, setCopiado] = useState(false);
  return (
    <article className="mx-auto max-w-3xl px-5 py-6 md:px-10 md:py-8">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 mb-4 md:hidden"
        onClick={() => seleccionar(null)}
      >
        <ArrowLeft /> Volver
      </Button>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {eyebrow}
      </p>
      <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-balance">
        {titulo}
      </h1>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span className="text-foreground">{proceso.despacho}</span>
        <span className="hidden sm:inline">·</span>
        <button
          className="inline-flex items-center gap-1.5 font-mono text-xs hover:text-foreground"
          onClick={() => {
            navigator.clipboard?.writeText(proceso.radicado);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1500);
          }}
          title="Copiar radicado"
        >
          {formatoRadicado(proceso.radicado)}
          {copiado ? <Check className="size-3" /> : <Copy className="size-3" />}
        </button>
      </div>
      {acciones && <div className="mt-5 flex flex-wrap gap-2">{acciones}</div>}
      <div className="mt-6 space-y-8 border-t pt-6">{children}</div>
      <p className="mt-10 flex gap-2 border-t pt-4 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" />
        Solo guardamos metadatos. El contenido del expediente permanece en la
        fuente oficial. Este aviso es informativo y no reemplaza la notificación
        judicial.
      </p>
    </article>
  );
}

function TituloSeccion({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </h2>
  );
}

function Nota({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

function Datos({
  filas,
  proceso: p,
}: {
  filas: [string, string][];
  proceso: Proceso;
}) {
  const todas: [string, string][] = [
    ...filas,
    ["Jurisdicción", p.jurisdiccion],
    ["Clase de proceso", p.reserva ? "Reservado" : p.clase],
    ["Ciudad", p.ciudad],
  ];
  return (
    <section>
      <TituloSeccion>Datos del proceso</TituloSeccion>
      {p.reserva && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          Proceso sometido a reserva. Solo se muestran el despacho, el radicado
          y el estado del acceso.
        </p>
      )}
      <dl className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 text-sm sm:grid-cols-[160px_1fr]">
        {todas.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="-mt-2 first-letter:uppercase sm:mt-0">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Acceso({
  proceso: p,
  sinTitulo,
  soloAcciones,
}: {
  proceso: Proceso;
  sinTitulo?: boolean;
  soloAcciones?: boolean;
}) {
  const { solicitudesAcceso, enviarSolicitudAcceso } = useBandeja();
  const [redactando, setRedactando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const enviada = solicitudesAcceso[p.id];
  const canal = canalAcceso(p);
  const { estado, vence, compartido } = p.acceso;
  const puedeAbrir = estado === "vigente" || estado === "sin_vencimiento" || estado === "por_vencer";

  const asunto = `Solicitud de ${estado === "sin_acceso" ? "acceso" : "nuevo acceso"} al expediente · Rad. ${formatoRadicado(p.radicado)}`;
  const cuerpo = `Señores
${p.despacho}

En mi calidad de apoderada dentro del proceso con radicado ${formatoRadicado(p.radicado)}, solicito respetuosamente ${
    estado === "sin_acceso"
      ? "se me comparta el acceso"
      : `se me comparta nuevamente el acceso, ya que el enlace ${estado === "vencido" ? `venció el ${diaMes(vence!)}` : `vence el ${diaMes(vence!)}`}`
  } al expediente electrónico.

Correo inscrito en el Registro Nacional de Abogados: ${USUARIO.correo}

Cordialmente,
${USUARIO.nombre}
${USUARIO.tarjeta}`;

  return (
    <section>
      {!sinTitulo && !soloAcciones && (
        <TituloSeccion>Acceso al expediente</TituloSeccion>
      )}
      <div
        className={`${sinTitulo || soloAcciones ? "" : "mt-3"} flex flex-wrap items-center justify-between gap-4`}
      >
        <div className={`text-sm ${soloAcciones ? "hidden" : ""}`}>
          <IndicadorAcceso estado={estado} className="font-medium">
            {textoAcceso(p)}
          </IndicadorAcceso>
          <p className="mt-1 text-muted-foreground">
            {compartido
              ? `Enlace del SGDE recibido en tu correo el ${diaMes(compartido)}${vence ? ` · ${estado === "vencido" ? "venció" : "vence"} el ${fechaLarga(vence, false)}` : ""}`
              : "No hay un enlace compartido a tu correo para este proceso."}
          </p>
        </div>
        {!enviada && !redactando && (
          <div className="flex gap-2">
            {puedeAbrir && (
              <Button
                variant={estado === "por_vencer" ? "outline" : "default"}
                size="sm"
              >
                <FolderOpen /> Abrir expediente
              </Button>
            )}
            {estado !== "vigente" && estado !== "sin_vencimiento" && (
              <Button
                size="sm"
                variant={puedeAbrir ? "default" : "default"}
                onClick={() => setRedactando(true)}
              >
                {canal === "correo" ? <Mail /> : <ExternalLink />}{" "}
                {estado === "por_vencer"
                  ? "Pedir renovación"
                  : estado === "sin_acceso"
                    ? "Solicitar acceso"
                    : "Solicitar nuevo acceso"}
              </Button>
            )}
          </div>
        )}
      </div>

      {redactando && !enviada && canal !== "correo" && (
        <div className="mt-4 rounded-md border px-4 py-3 text-sm">
          <p className="font-medium">Pídelo en {canal === "samai" ? "SAMAI" : "SIUGJ"}</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Entra a {canal === "samai" ? "la ventanilla virtual de SAMAI" : "el portal de SIUGJ"} con tu usuario.</li>
            <li>
              Busca el radicado <span className="font-mono text-xs text-foreground">{formatoRadicado(p.radicado)}</span>.
            </li>
            <li>Usa la opción de solicitar acceso al expediente.</li>
          </ol>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <a
              href={canal === "samai" ? "https://samai.consejodeestado.gov.co/" : "https://siugj.ramajudicial.gov.co/"}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ size: "sm" })}
            >
              <ExternalLink /> Ir a {canal === "samai" ? "SAMAI" : "SIUGJ"}
            </a>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRedactando(false)}>
                Cancelar
              </Button>
              <Button variant="outline" size="sm" onClick={() => { enviarSolicitudAcceso(p.id); setRedactando(false); }}>
                <Check /> Ya la pedí
              </Button>
            </div>
          </div>
        </div>
      )}

      {redactando && !enviada && canal === "correo" && (
        <div className="mt-4 rounded-md border">
          <div className="space-y-1.5 border-b px-4 py-3 text-sm">
            <p>
              <span className="inline-block w-14 text-muted-foreground">Para</span>
              {p.correoDespacho}
            </p>
            <p>
              <span className="inline-block w-14 text-muted-foreground">Asunto</span>
              {asunto}
            </p>
          </div>
          <pre className="whitespace-pre-wrap px-4 py-3 font-sans text-sm leading-relaxed">{cuerpo}</pre>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5">
            <p className="text-xs text-muted-foreground">Borrador listo. Lo envías tú desde tu correo inscrito.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={() => setRedactando(false)}>
                Cancelar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(`Para: ${p.correoDespacho}\nAsunto: ${asunto}\n\n${cuerpo}`);
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 1500);
                }}
              >
                {copiado ? <Check /> : <Copy />} {copiado ? "Copiado" : "Copiar"}
              </Button>
              <a
                href={`mailto:${p.correoDespacho}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Mail /> Abrir en mi correo
              </a>
              <Button size="sm" onClick={() => { enviarSolicitudAcceso(p.id); setRedactando(false); }}>
                <Check /> Ya la envié
              </Button>
            </div>
          </div>
        </div>
      )}

      {enviada && (
        <p className="mt-4 flex items-center gap-2 rounded-md bg-muted px-3 py-2.5 text-sm">
          <Clock className="size-4 text-muted-foreground" />
          Marcaste la solicitud como {canal === "correo" ? "enviada" : "hecha"} hoy a las {hora(enviada)}
          {canal === "correo" ? ` a ${p.correoDespacho}` : ` en ${canal === "samai" ? "SAMAI" : "SIUGJ"}`}. Te avisaremos cuando llegue el nuevo enlace.
        </p>
      )}
    </section>
  );
}

function BotonFuente({ fuente }: { fuente: string }) {
  const url = URL_FUENTE[fuente];
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <ExternalLink /> Ver en{" "}
      {fuente === "Publicaciones Procesales" ? "Publicaciones" : fuente}
    </a>
  );
}

function BotonLeida({ id }: { id: string }) {
  const { esNueva, marcar } = useBandeja();
  const nueva = esNueva(id);
  return (
    <Button variant="ghost" size="sm" onClick={() => marcar(id, nueva)}>
      <Check /> {nueva ? "Marcar como leída" : "Marcar como no leída"}
    </Button>
  );
}

/**
 * Detalle de una novedad, en línea debajo de su fila. Responde en orden:
 * 1. Lo esencial de un vistazo (franja de datos).
 * 2. Qué puedes abrir (actuación, documento y expediente, cada uno con su acción).
 * 3. De qué proceso es.
 * Solo metadatos: no se muestran la anotación textual ni las partes (traen nombres y cédulas),
 * ni la hora (las fuentes solo dan la fecha).
 */
export function CuerpoNovedad({ n }: { n: Novedad }) {
  const { procesos, irA } = useBandeja();
  const p = procesos.find((x) => x.id === n.procesoId)!;
  const fuentes = [n.fuente, ...(n.tambienEn ?? [])].filter((f) => URL_FUENTE[f] || f === "Correo inscrito");
  const doc = n.documento;

  return (
    <div className="max-w-4xl space-y-6">
      {/* 1. Franja con lo esencial */}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-medium">{n.tipo}</span>
        <span className="text-muted-foreground/50">·</span>
        <span>{diaMes(n.fecha)}</span>
        <span className="text-muted-foreground/50">·</span>
        <span className="text-muted-foreground">{fuentes.join(" y ")}</span>
        <span className="text-muted-foreground/50">·</span>
        <IndicadorAcceso estado={p.acceso.estado}>{textoAcceso(p)}</IndicadorAcceso>
      </p>

      {/* 2. Qué puedes abrir */}
      <section>
        <Titulo>Qué puedes abrir</Titulo>
        <ul className="mt-2 divide-y border-y">
          {fuentes.map((f) => (
            <Abrible
              key={f}
              icono={ExternalLink}
              titulo={f === "Correo inscrito" ? "Correo del despacho" : `Actuación en ${f}`}
              detalle={`${f === "Correo inscrito" ? "Recibido" : "Publicada"} el ${fechaLarga(n.fecha, false)}`}
              accion={
                URL_FUENTE[f] ? (
                  <a href={URL_FUENTE[f]} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Abrir en {f === "Publicaciones Procesales" ? "Publicaciones" : f}
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">En tu buzón</span>
                )
              }
            />
          ))}
          <Abrible
            icono={FileText}
            titulo={doc ? (doc.estado === "pendiente" ? `Documento pendiente: auto del ${diaMes(n.fecha)}` : "Tiene documento") : "Sin documento"}
            detalle={
              doc
                ? doc.estado === "pendiente"
                  ? "Aún no aparece en las fuentes. Se busca de nuevo en la próxima corrida."
                  : `La fuente indica que la actuación trae documento. Se abre en ${n.fuente}; no guardamos su contenido.`
                : "La fuente no indica documento para esta actuación."
            }
            tono={doc?.estado === "pendiente" ? "text-amber-700" : undefined}
            accion={
              doc && doc.estado !== "pendiente" ? (
                <a href={URL_FUENTE[n.fuente] ?? URL_FUENTE.CPNU} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Abrir documento
                </a>
              ) : null
            }
          />
          <li className="py-3">
            <div className="flex items-start gap-3">
              <FolderOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Expediente digital (SGDE)</p>
                <p className="text-xs text-muted-foreground">
                  {p.acceso.compartido
                    ? `Enlace recibido el ${diaMes(p.acceso.compartido)} en tu correo inscrito${p.acceso.vence ? ` · ${p.acceso.estado === "vencido" ? "venció" : "vence"} el ${fechaLarga(p.acceso.vence, false)}` : ""}`
                    : "No hay un enlace compartido a tu correo para este proceso."}
                </p>
                <div className="mt-2">
                  <Acceso key={p.id} proceso={p} soloAcciones />
                </div>
              </div>
            </div>
          </li>
        </ul>
      </section>

      {/* 3. Proceso */}
      <section>
        <Titulo>Proceso</Titulo>
        <div className="mt-2 space-y-1 text-sm">
          <p className="font-medium">{p.despacho}</p>
          <p className="font-mono text-xs text-muted-foreground">{formatoRadicado(p.radicado)}</p>
          {p.reserva ? (
            <p className="flex items-start gap-2 pt-1 text-muted-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" /> Proceso sometido a reserva.
            </p>
          ) : (
            <p className="text-muted-foreground">
              {p.jurisdiccion} · {p.clase} · {p.ciudad}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => irA("procesos", { tipo: "proceso", id: p.id })}>
            <FolderOpen /> Ver proceso completo
          </Button>
          <BotonLeida id={n.id} />
        </div>
      </section>
    </div>
  );
}

function Cuadro({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border px-4 py-3">
      <h2 className="mb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{titulo}</h2>
      <dl className="divide-y text-sm">{children}</dl>
    </section>
  );
}

function FilaC({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-1.5">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{children}</h3>;
}

function Abrible({
  icono: Icono,
  titulo,
  detalle,
  accion,
  tono,
}: {
  icono: React.ElementType;
  titulo: string;
  detalle: string;
  accion: React.ReactNode;
  tono?: string;
}) {
  return (
    <li className="flex items-center gap-3 py-3">
      <Icono className={`size-4 shrink-0 ${tono ?? "text-muted-foreground"}`} />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-medium ${tono ?? ""}`}>{titulo}</p>
        <p className="text-xs text-muted-foreground">{detalle}</p>
      </div>
      <div className="shrink-0">{accion}</div>
    </li>
  );
}

export function descargarIcs(titulo: string, iso: string, p: Proceso) {
  const ini = new Date(iso);
  const fin = new Date(ini.getTime() + 60 * 60 * 1000);
  const f = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Radicado Al Dia//ES",
    "BEGIN:VEVENT",
    `UID:${p.radicado}-${f(ini)}`,
    `DTSTAMP:${f(new Date())}`,
    `DTSTART:${f(ini)}`,
    `DTEND:${f(fin)}`,
    `SUMMARY:${titulo}`,
    `DESCRIPTION:${p.despacho} · Rad. ${formatoRadicado(p.radicado)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `audiencia-${p.radicado}.ics`;
  a.click();
}

