"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CalendarDays, FileText, Inbox, LayoutList, ListChecks, Loader2, LogOut, Menu, RefreshCw, Search, Send, ShieldCheck, TriangleAlert } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import * as api from "@/lib/api";
import type { DatosBandeja } from "@/lib/api";
import { ETAPAS, diaMes, diasHasta, fechaCorta, hora, resultadoCobertura, textoAcceso, type TipoTarea } from "@/lib/data";
import { Logo } from "@/components/logo";
import { BotonAgregar } from "./agregar";
import { Cobertura } from "./cobertura";
import { Detalle } from "./detalle";
import { Ctx, type BandejaCtx, type Carpeta, type Seleccion } from "./estado";
import { ListaProcesos, ListaSolicitudes } from "./listas";
import { AgendaVista } from "./agenda";
import { AvisosDispositivo, ResumenCorreo } from "./avisos";
import { NovedadesVista } from "./novedades";
import { ModalTarea, TareasVista } from "./tareas";
import { Resumen } from "./resumen";

const diaYHora = (iso: string) => {
  const dia = diasHasta(iso) === 0 ? "hoy" : fechaCorta(iso).toLowerCase();
  return `${dia} a las ${hora(iso)}`;
};

/** Aplica el cambio en pantalla de una vez y lo guarda en el servidor. */
type Cambiar = (local: (d: DatosBandeja) => DatosBandeja, guardar: () => Promise<unknown>) => Promise<void>;

/** Carga los datos de la API y los mantiene al día. */
export function Bandeja() {
  const router = useRouter();
  const [datos, setDatos] = useState<DatosBandeja | null>(null);
  const [error, setError] = useState("");
  // Una respuesta pedida antes de un cambio, o mientras se guarda, trae datos viejos: se descarta.
  const version = useRef(0);
  const guardando = useRef(0);

  const recargar = useCallback(async () => {
    const v = version.current;
    try {
      const d = await api.getBandeja();
      if (v !== version.current || guardando.current) return;
      setDatos(d);
      setError("");
    } catch (e) {
      if (e instanceof api.ErrorApi && e.codigo === 401) return router.replace("/");
      setError((e as Error).message);
    }
  }, [router]);

  const cambiar = useCallback<Cambiar>(
    async (local, guardar) => {
      version.current++;
      guardando.current++;
      setDatos((d) => d && local(d));
      let fallo = "";
      try {
        await guardar();
      } catch (e) {
        fallo = (e as Error).message;
      }
      guardando.current--;
      if (!fallo) return;
      await recargar(); // vuelve a mostrar lo que sí está guardado
      setError(`No se guardó el último cambio. ${fallo}`);
    },
    [recargar]
  );

  // Cada 3 segundos mientras se revisan las fuentes; si no, cada minuto, para que las corridas programadas lleguen solas.
  const actualizando = datos?.actualizando;
  useEffect(() => {
    const inicio = setTimeout(recargar, 0);
    const t = setInterval(recargar, actualizando ? 3000 : 60000);
    return () => {
      clearTimeout(inicio);
      clearInterval(t);
    };
  }, [recargar, actualizando]);

  if (!datos)
    return (
      <div role="status" className="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center text-sm text-muted-foreground">
        {error ? (
          <>
            <p>No pudimos cargar tu bandeja. {error}</p>
            <Button onClick={recargar}>
              <RefreshCw /> Reintentar
            </Button>
          </>
        ) : (
          <>
            <Loader2 className="size-5 animate-spin" />
            <p>Cargando tu bandeja…</p>
          </>
        )}
      </div>
    );
  return <Contenido datos={datos} error={error} cambiar={cambiar} recargar={recargar} />;
}

function Contenido({ datos, error, cambiar, recargar }: { datos: DatosBandeja; error: string; cambiar: Cambiar; recargar: () => Promise<void> }) {
  const router = useRouter();
  const { usuario, procesos, novedades, solicitudes, audiencias, tareas, cobertura, actualizando, ultimaSincronizacion, avisosRevision } = datos;
  // Al volver de Google (?gmail=…) se abre la Revisión, donde está la tarjeta del buzón.
  const [carpeta, setCarpeta] = useState<Carpeta>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("gmail") ? "cobertura" : "resumen"));
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [busqueda, setBusqueda] = useState("");
  const [menu, setMenu] = useState(false);

  // Aviso breve cuando termina una revisión.
  const [antes, setAntes] = useState(actualizando);
  const [recienTerminada, setRecienTerminada] = useState(false);
  if (antes !== actualizando) {
    setAntes(actualizando);
    setRecienTerminada(!actualizando);
  }
  useEffect(() => {
    if (!recienTerminada) return;
    const t = setTimeout(() => setRecienTerminada(false), 8000);
    return () => clearTimeout(t);
  }, [recienTerminada]);

  const porId = useMemo(() => new Map(procesos.map((p) => [p.id, p])), [procesos]);
  const [soloDestacados, setSoloDestacados] = useState(false);
  const [modalTarea, setModalTarea] = useState<{ procesoId?: string; tipo?: TipoTarea; desde?: string } | null>(null);
  const nuevas = novedades.filter((n) => !n.leida);

  const cambiarNovedad = (id: string, cambio: { leida?: boolean; archivada?: boolean }) =>
    cambiar(
      (d) => ({ ...d, novedades: d.novedades.map((n) => (n.id === id ? { ...n, ...cambio } : n)) }),
      () => api.marcarNovedad(id, cambio)
    );

  const seleccionar = (s: Seleccion) => {
    setSeleccion(s);
    if (!s) return;
    api.anotarEnBitacora(s.tipo, s.id);
    // Abrir una novedad no la marca como revisada: solo el ✓ de la novedad o "Marcar todo revisado".
  };

  const ctx: BandejaCtx = {
    ...datos,
    procesoPorId: (id) => porId.get(id)!,
    carpeta,
    irA: (c, s = null) => {
      setCarpeta(c);
      setBusqueda("");
      seleccionar(s);
      setMenu(false);
    },
    seleccion,
    seleccionar,
    marcar: (id, leida) => cambiarNovedad(id, { leida }),
    marcarTodas: () => cambiar((d) => ({ ...d, novedades: d.novedades.map((n) => ({ ...n, leida: true })) }), api.leerTodas),
    archivar: (id, si) => {
      cambiarNovedad(id, si ? { archivada: true, leida: true } : { archivada: false });
      if (si && seleccion?.tipo === "novedad" && seleccion.id === id) setSeleccion(null);
    },
    busqueda,
    confirmarSolicitudAcceso: (id) =>
      cambiar(
        (d) => ({ ...d, procesos: d.procesos.map((p) => (p.id === id ? { ...p, solicitudAcceso: new Date().toISOString() } : p)) }),
        () => api.confirmarSolicitudAcceso(id)
      ),
    agregarProceso: async (radicado, acceso) => {
      await api.agregarProceso(radicado, acceso);
      await recargar();
    },
    agregarLote: async (radicados) => {
      const r = await api.agregarLote(radicados);
      await recargar();
      return r;
    },
    destacar: (id, si) =>
      cambiar(
        (d) => ({ ...d, procesos: d.procesos.map((p) => (p.id === id ? { ...p, destacado: si } : p)) }),
        () => api.destacarProceso(id, si)
      ),
    soloDestacados,
    setSoloDestacados,
    agregarSolicitud: async (s) => {
      await api.agregarSolicitud(s);
      await recargar();
    },
    nuevaTarea: (procesoId, sugerido) => setModalTarea({ procesoId, ...sugerido }),
    crearTarea: async (t) => {
      const { id } = await api.crearTarea(t);
      await recargar();
      return id;
    },
    cambiarTarea: (id, c) =>
      cambiar(
        (d) => ({
          ...d,
          tareas: d.tareas.map((t) => {
            if (t.id !== id) return t;
            const fecha = new Date().toISOString();
            const paso = c.estado && c.estado !== t.estado ? { estado: c.estado, fecha } : { estado: "editada" as const, fecha };
            return { ...t, ...c, actualizada: fecha, historial: [...t.historial, paso] };
          }),
        }),
        () => api.cambiarTarea(id, c)
      ),
    agregarAudiencia: async (a) => {
      const { id } = await api.agregarAudiencia(a);
      await recargar();
      return id;
    },
    ejecutar: async () => {
      await cambiar((d) => ({ ...d, actualizando: true }), api.ejecutarCorrida);
      await recargar();
    },
    recargar,
  };

  const conteos = useMemo(
    () => ({
      resumen: 0,
      novedades: novedades.filter((n) => !n.leida).length,
      solicitudes: solicitudes.filter((s) => s.etapa < ETAPAS.length - 1).length,
      // Tareas abiertas que vencieron o son para hoy.
      tareas: tareas.filter((t) => (t.estado === "pendiente" || t.estado === "en_curso") && t.vence && diasHasta(`${t.vence}T12:00:00-05:00`) <= 0).length,
      agenda: audiencias.filter((a) => diasHasta(a.fecha) >= 0 && diasHasta(a.fecha) <= 7).length,
      // Accesos vencidos o por vencer: lo que pide acción en esta página.
      procesos: procesos.filter((p) => (p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && !p.solicitudAcceso).length,
      cobertura: Object.values(cobertura).filter((c) => resultadoCobertura(c) === "Hoy no se revisó").length,
    }),
    [novedades, procesos, solicitudes, tareas, audiencias, cobertura]
  );

  const iniciales = (usuario.nombre ? usuario.nombre.split(" ").slice(0, 2).map((x) => x[0]).join("") : usuario.correo.slice(0, 2));

  // Avisos de la campana: novedades sin revisar y accesos vencidos o por vencer.
  const avisos = [
    ...procesos
      .filter((p) => (p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && !p.solicitudAcceso)
      .sort((a, b) => a.acceso.vence!.localeCompare(b.acceso.vence!))
      .map((p) => ({
        clave: `a-${p.id}`,
        tono: p.acceso.estado === "vencido" ? "bg-red-600" : "bg-amber-500",
        titulo: `${p.acceso.estado === "vencido" ? "Acceso vencido" : "Acceso por vencer"} · ${p.despacho}`,
        detalle: textoAcceso(p),
        cuando: diaMes(p.acceso.vence!),
        ir: () => ctx.irA("procesos", { tipo: "proceso", id: p.id }),
      })),
    ...nuevas.map((n) => ({
      clave: `n-${n.id}`,
      tono: "bg-primary",
      titulo: `${n.tipo} · ${n.fuente}`,
      detalle: ctx.procesoPorId(n.procesoId).despacho,
      cuando: diaMes(n.fecha),
      ir: () => ctx.irA("novedades", { tipo: "novedad", id: n.id }),
    })),
  ];

  const textoRevision = ultimaSincronizacion && diaYHora(ultimaSincronizacion);
  const ids = Object.keys(cobertura);
  const faltan = ids.filter((id) => Object.values(cobertura[id]).some((r) => r.estado === "pend")).length;
  const conFallo = ids.filter((id) => Object.values(cobertura[id]).some((r) => r.estado === "fallo")).length;

  const lista = {
    novedades: <NovedadesVista />,
    solicitudes: <ListaSolicitudes />,
    agenda: null,
    procesos: <ListaProcesos />,
    resumen: null,
    cobertura: null,
    tareas: null,
  }[carpeta];

  return (
    <Ctx.Provider value={ctx}>
      <div className="flex h-dvh flex-col bg-background">
        {/* Barra superior */}
        <header className="flex h-14 shrink-0 items-center gap-3 bg-primary px-3 text-primary-foreground md:px-5">
          <Button
            variant="ghost"
            size="icon"
            className="text-primary-foreground hover:bg-white/10 hover:text-primary-foreground md:hidden"
            onClick={() => setMenu(true)}
            aria-label="Abrir menú"
          >
            <Menu />
          </Button>
          <button onClick={() => ctx.irA("resumen")} aria-label="LitiGO, ir al resumen" className="text-left md:w-[208px]">
            <Logo />
          </button>

          <div className="relative hidden max-w-xl flex-1 sm:block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                if ((carpeta === "resumen" || carpeta === "cobertura") && e.target.value) setCarpeta("procesos");
              }}
              placeholder="Buscar por radicado, despacho o ciudad"
              aria-label="Buscar"
              className="h-9 border-white bg-white pl-9 text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:ring-white/40"
            />
          </div>

          <div className="ml-auto flex items-center gap-2 md:gap-4">
            <button
              onClick={() => ctx.irA("cobertura")}
              className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs text-primary-foreground/80 hover:bg-white/10 hover:text-primary-foreground lg:flex"
              title="Última vez que se consultaron las fuentes de tus procesos"
            >
              {actualizando ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Actualizando procesos…
                </>
              ) : (
                <>
                  <RefreshCw className="size-3.5" /> {ultimaSincronizacion ? `Última revisión: ${textoRevision}` : "Aún no se han revisado las fuentes"}
                </>
              )}
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger
                className="relative flex size-9 items-center justify-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/50"
                aria-label={`Notificaciones: ${avisos.length} sin revisar`}
              >
                <Bell className="size-5" />
                {avisos.length > 0 && (
                  <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-white px-1 text-[10px] font-semibold leading-4 text-primary">
                    {avisos.length}
                  </span>
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-1rem))] p-0">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex items-center justify-between border-b px-3 py-2.5">
                    <span className="text-sm font-semibold text-foreground">Notificaciones</span>
                    <span className="text-xs font-normal">{avisos.length} sin revisar</span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <AvisosDispositivo />
                <ResumenCorreo />
                <div className="max-h-96 overflow-y-auto py-1">
                  {avisos.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Estás al día.</p>}
                  {avisos.map((a) => (
                    <DropdownMenuItem key={a.clave} onClick={a.ir} className="items-start gap-3 px-3 py-2.5">
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.tono}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-foreground">{a.titulo}</span>
                        <span className="block truncate text-xs text-muted-foreground">{a.detalle}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{a.cuando}</span>
                    </DropdownMenuItem>
                  ))}
                </div>
                <DropdownMenuSeparator className="my-0" />
                <DropdownMenuItem onClick={() => ctx.irA("novedades")} className="justify-center py-2.5 text-sm text-primary">
                  Ver todas las novedades
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-white/50" aria-label="Cuenta">
                <Avatar className="size-9">
                  <AvatarFallback className="bg-white text-xs font-semibold text-primary uppercase">{iniciales}</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    {usuario.nombre && <p className="text-sm font-medium text-foreground">{usuario.nombre}</p>}
                    <p className="text-xs font-normal break-all">{usuario.correo}</p>
                    {usuario.tarjeta && <p className="text-xs font-normal">{usuario.tarjeta}</p>}
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => api.salir().then(() => router.push("/"))}>
                  <LogOut /> Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {error && (
          <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 md:px-6">
            <TriangleAlert className="size-3.5" /> {error} Estás viendo lo último que se cargó.
            <button onClick={recargar} className="font-semibold underline-offset-2 hover:underline">
              Reintentar
            </button>
          </div>
        )}
        {!actualizando && avisosRevision.length > 0 && (
          <div role="status" className="shrink-0 space-y-1 border-b bg-amber-50 px-4 py-2 text-xs text-amber-900 md:px-6">
            {avisosRevision.map((a) => (
              <p key={a} className="flex items-start gap-2">
                <TriangleAlert className="mt-px size-3.5 shrink-0" /> {a}
              </p>
            ))}
          </div>
        )}
        {(actualizando || recienTerminada) && (
          <div role="status" className="relative shrink-0 border-b bg-muted/60 px-4 py-2 text-xs md:px-6">
            {actualizando ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin text-primary" />
                <span className="text-foreground">{textoRevision ? `Mostrando lo guardado de la última revisión (${textoRevision})` : "Primera revisión de tus procesos"}</span>
                {faltan > 0 ? `Revisando las fuentes: ${ids.length - faltan} de ${ids.length} procesos listos.` : "Revisando las fuentes."} Puedes seguir trabajando.
              </span>
            ) : conFallo > 0 ? (
              <span className="flex items-center gap-2 text-amber-900">
                <TriangleAlert className="size-3.5" /> Revisión terminada, pero en {conFallo} {conFallo === 1 ? "proceso" : "procesos"} no respondieron todas las fuentes.
                <button onClick={() => ctx.irA("cobertura")} className="font-semibold underline-offset-2 hover:underline">
                  Ver cuáles
                </button>
              </span>
            ) : avisosRevision.length > 0 ? (
              <span>Revisión terminada.</span>
            ) : (
              <span className="flex items-center gap-2 text-emerald-800">
                <Check className="size-3.5" /> Procesos actualizados. La bandeja ya muestra lo último de las fuentes.
              </span>
            )}
            {actualizando && faltan > 0 && (
              <span className="absolute bottom-0 left-0 h-0.5 bg-primary transition-all duration-700" style={{ width: `${((ids.length - faltan) / ids.length) * 100}%` }} />
            )}
          </div>
        )}
        <div className="flex min-h-0 flex-1">
          {/* Navegación lateral */}
          <aside className="hidden w-[228px] shrink-0 border-r bg-sidebar md:block">
            <Navegacion carpeta={carpeta} conteos={conteos} irA={ctx.irA} />
          </aside>
          <Sheet open={menu} onOpenChange={setMenu}>
            <SheetContent side="left" className="w-[260px] bg-sidebar p-0">
              <SheetTitle className="sr-only">Menú</SheetTitle>
              <div className="pt-10">
                <Navegacion carpeta={carpeta} conteos={conteos} irA={ctx.irA} />
              </div>
            </SheetContent>
          </Sheet>

          {carpeta === "resumen" || carpeta === "cobertura" || carpeta === "novedades" || carpeta === "tareas" || carpeta === "agenda" ? (
            <main className="relative min-w-0 flex-1 overflow-y-auto">
              {carpeta === "resumen" ? <Resumen /> : carpeta === "cobertura" ? <Cobertura /> : carpeta === "tareas" ? <TareasVista /> : carpeta === "agenda" ? <AgendaVista /> : <NovedadesVista />}
            </main>
          ) : (
            <>
              <section className={`relative min-w-0 shrink-0 overflow-y-auto border-r md:w-[380px] lg:w-[420px] ${seleccion ? "hidden md:block" : "w-full"}`}>
                {lista}
              </section>
              <main className={`relative min-w-0 flex-1 overflow-y-auto ${seleccion ? "" : "hidden md:block"}`}>
                <Detalle />
              </main>
            </>
          )}
        </div>
        <BotonAgregar />
        {modalTarea && <ModalTarea procesoId={modalTarea.procesoId} tipoInicial={modalTarea.tipo} desde={modalTarea.desde} cerrar={() => setModalTarea(null)} />}
      </div>
    </Ctx.Provider>
  );
}

const CARPETAS: { id: Carpeta; nombre: string; icono: React.ElementType }[] = [
  { id: "resumen", nombre: "Resumen", icono: LayoutList },
  { id: "novedades", nombre: "Novedades", icono: Inbox },
  { id: "procesos", nombre: "Procesos", icono: FileText },
  { id: "solicitudes", nombre: "Memoriales", icono: Send },
  { id: "tareas", nombre: "Tareas", icono: ListChecks },
  { id: "agenda", nombre: "Agenda", icono: CalendarDays },
  { id: "cobertura", nombre: "Revisión", icono: ShieldCheck },
];

function Navegacion({ carpeta, conteos, irA }: { carpeta: Carpeta; conteos: Record<Carpeta, number>; irA: (c: Carpeta) => void }) {
  return (
    <nav className="flex h-full flex-col justify-between p-3">
      <ul className="space-y-0.5">
        {CARPETAS.map(({ id, nombre, icono: Icono }) => {
          const activa = carpeta === id;
          const n = conteos[id];
          const destacar = id === "novedades" || id === "procesos" || id === "cobertura" || id === "tareas";
          return (
            <li key={id}>
              <button
                onClick={() => irA(id)}
                className={`flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm transition-colors ${
                  activa ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-foreground/75 hover:bg-sidebar-accent/60 hover:text-foreground"
                }`}
              >
                <Icono className="size-4 shrink-0" />
                <span className="flex-1 text-left">{nombre}</span>
                {n > 0 && (
                  <span className={`text-xs tabular-nums ${destacar ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{n}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
