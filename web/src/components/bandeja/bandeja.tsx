"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, CalendarDays, FileText, FolderLock, Inbox, LayoutList, Loader2, LogOut, Menu, RefreshCw, Search, Send, ShieldCheck } from "lucide-react";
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
import { AHORA, AUDIENCIAS, COBERTURA, CORRIDAS, ETAPAS, NOVEDADES, PROCESOS, SOLICITUDES, USUARIO, diaMes, diasHasta, hora, textoAcceso, type Corrida, type Proceso } from "@/lib/data";
import { marca } from "@/lib/fuentes";
import { Cobertura, PASOS_CORRIDA } from "./cobertura";
import { Detalle } from "./detalle";
import { Ctx, type BandejaCtx, type Carpeta, type Seleccion } from "./estado";
import { ListaAgenda, ListaExpedientes, ListaProcesos, ListaSolicitudes } from "./listas";
import { NovedadesVista } from "./novedades";
import { Resumen } from "./resumen";


export function Bandeja() {
  const router = useRouter();
  const [carpeta, setCarpeta] = useState<Carpeta>("resumen");
  const [seleccion, setSeleccion] = useState<Seleccion>(null);
  const [leidas, setLeidas] = useState<Set<string>>(new Set());
  const [archivadas, setArchivadas] = useState<Set<string>>(new Set());
  const [busqueda, setBusqueda] = useState("");
  const [solicitudesAcceso, setSolicitudesAcceso] = useState<Record<string, string>>({});
  const [procesos, setProcesos] = useState<Proceso[]>(PROCESOS);
  const [menu, setMenu] = useState(false);
  const [corridas, setCorridas] = useState<Corrida[]>(CORRIDAS);
  // Al entrar no se espera la revisión de las fuentes (puede tardar minutos): se muestra lo guardado
  // y la corrida arranca de inmediato en segundo plano.
  const [pasoCorrida, setPasoCorrida] = useState(0);
  const [origenCorrida, setOrigenCorrida] = useState<"Ingreso" | "Manual">("Ingreso");
  const [actualizado, setActualizado] = useState(false);
  const corriendo = pasoCorrida >= 0;

  // Simulación de una corrida manual ("Ejecutar ahora").
  useEffect(() => {
    if (pasoCorrida < 0) return;
    const t = setTimeout(() => {
      if (pasoCorrida + 1 < PASOS_CORRIDA.length) return setPasoCorrida(pasoCorrida + 1);
      setPasoCorrida(-1);
      setActualizado(true);
      setCorridas((prev) => [
        { id: `c${prev.length + 1}`, inicio: new Date(AHORA.getTime() + (prev.length - CORRIDAS.length + 1) * 60000).toISOString(), modo: origenCorrida, duracion: "5 min 58 s", revisados: 18, total: 20, fallos: 2, quien: USUARIO.nombre.split(" ").slice(0, 2).join(" ") },
        ...prev,
      ]);
    }, 700);
    return () => clearTimeout(t);
  }, [pasoCorrida, origenCorrida]);

  useEffect(() => {
    if (!actualizado) return;
    const t = setTimeout(() => setActualizado(false), 4000);
    return () => clearTimeout(t);
  }, [actualizado]);

  const esNueva = useCallback((id: string) => !NOVEDADES.find((n) => n.id === id)!.leida && !leidas.has(id), [leidas]);
  const sinRevisar = NOVEDADES.filter((n) => esNueva(n.id)).length;


  const marcar = useCallback((id: string, leida: boolean) => {
    setLeidas((prev) => {
      const s = new Set(prev);
      if (leida) s.add(id);
      else s.delete(id);
      return s;
    });
  }, []);

  const seleccionar = useCallback(
    (s: Seleccion) => {
      setSeleccion(s);
      if (s?.tipo === "novedad") marcar(s.id, true);
    },
    [marcar]
  );

  const ctx: BandejaCtx = {
    carpeta,
    irA: (c, s = null) => {
      setCarpeta(c);
      setBusqueda("");
      seleccionar(s);
      setMenu(false);
    },
    seleccion,
    seleccionar,
    leidas,
    esNueva,
    marcar,
    marcarTodas: () => setLeidas(new Set(NOVEDADES.map((n) => n.id))),
    archivadas,
    archivar: (id, si) => {
      setArchivadas((prev) => {
        const s = new Set(prev);
        if (si) s.add(id);
        else s.delete(id);
        return s;
      });
      if (si) {
        marcar(id, true);
        if (seleccion?.tipo === "novedad" && seleccion.id === id) setSeleccion(null);
      }
    },
    busqueda,
    solicitudesAcceso,
    enviarSolicitudAcceso: (id) => setSolicitudesAcceso((p) => ({ ...p, [id]: AHORA.toISOString() })),
    procesos,
    agregarProceso: (p) => setProcesos((prev) => [p, ...prev]),
    corridas,
    corriendo,
    pasoCorrida,
    ejecutar: () => {
      if (corriendo) return;
      setOrigenCorrida("Manual");
      setPasoCorrida(0);
    },
  };

  const conteos = useMemo(
    () => ({
      resumen: 0,
      novedades: sinRevisar,
      expedientes: procesos.filter((p) => (p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && !solicitudesAcceso[p.id]).length,
      solicitudes: SOLICITUDES.filter((s) => s.etapa < ETAPAS.length - 1).length,
      agenda: AUDIENCIAS.filter((a) => diasHasta(a.fecha) >= 0 && diasHasta(a.fecha) <= 7).length,
      procesos: procesos.length,
      cobertura: Object.values(COBERTURA).filter((c) => Object.values(c).some((r) => r.estado === "fallo" || r.estado === "tuyo")).length,
    }),
    [sinRevisar, procesos, solicitudesAcceso]
  );

  // Avisos de la campana: novedades sin revisar y accesos vencidos o por vencer.
  const avisos = [
    ...procesos
      .filter((p) => (p.acceso.estado === "vencido" || p.acceso.estado === "por_vencer") && !solicitudesAcceso[p.id])
      .sort((a, b) => a.acceso.vence!.localeCompare(b.acceso.vence!))
      .map((p) => ({
        clave: `a-${p.id}`,
        tono: p.acceso.estado === "vencido" ? "bg-red-600" : "bg-amber-500",
        titulo: `${p.acceso.estado === "vencido" ? "Acceso vencido" : "Acceso por vencer"} · ${p.despacho}`,
        detalle: textoAcceso(p),
        cuando: diaMes(p.acceso.vence!),
        ir: () => ctx.irA("expedientes", { tipo: "proceso", id: p.id }),
      })),
    ...NOVEDADES.filter((n) => esNueva(n.id)).map((n) => ({
      clave: `n-${n.id}`,
      tono: "bg-primary",
      titulo: `${n.tipo} · ${n.fuente}`,
      detalle: procesos.find((p) => p.id === n.procesoId)?.despacho ?? "",
      cuando: diaMes(n.fecha),
      ir: () => ctx.irA("novedades", { tipo: "novedad", id: n.id }),
    })),
  ];

  const lista = {
    novedades: <NovedadesVista />,
    expedientes: <ListaExpedientes />,
    solicitudes: <ListaSolicitudes />,
    agenda: <ListaAgenda />,
    procesos: <ListaProcesos />,
    resumen: null,
    cobertura: null,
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
          <button onClick={() => ctx.irA("resumen")} className={`${marca.className} text-left text-xl tracking-tight md:w-[208px]`}>
            Radicado Al Día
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
              {corriendo ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Actualizando procesos…
                </>
              ) : (
                <>
                  <RefreshCw className="size-3.5" /> Procesos actualizados hoy a las {hora(corridas[0].inicio)}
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
              <DropdownMenuContent align="end" className="w-96 p-0">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex items-center justify-between border-b px-3 py-2.5">
                    <span className="text-sm font-semibold text-foreground">Notificaciones</span>
                    <span className="text-xs font-normal">{avisos.length} sin revisar</span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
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
                  <AvatarFallback className="bg-white text-xs font-semibold text-primary">LR</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <p className="text-sm font-medium text-foreground">{USUARIO.nombre}</p>
                    <p className="text-xs font-normal">{USUARIO.correo}</p>
                    <p className="text-xs font-normal">{USUARIO.tarjeta}</p>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/")}>
                  <LogOut /> Cerrar sesión
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {(corriendo || actualizado) && (
          <div role="status" className="relative shrink-0 border-b bg-muted/60 px-4 py-2 text-xs md:px-6">
            {corriendo ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin text-primary" />
                <span className="text-foreground">Mostrando lo guardado de la corrida de las {hora(CORRIDAS[0].inicio)}</span>
                Actualizando tus procesos en segundo plano: {PASOS_CORRIDA[pasoCorrida].split(":")[0].toLowerCase()} ({pasoCorrida + 1} de {PASOS_CORRIDA.length}). Puedes seguir trabajando.
              </span>
            ) : (
              <span className="flex items-center gap-2 text-emerald-800">
                <Check className="size-3.5" /> Procesos actualizados. La bandeja ya muestra lo último de las fuentes.
              </span>
            )}
            {corriendo && (
              <span className="absolute bottom-0 left-0 h-0.5 bg-primary transition-all duration-700" style={{ width: `${((pasoCorrida + 1) / PASOS_CORRIDA.length) * 100}%` }} />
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

          {carpeta === "resumen" || carpeta === "cobertura" ? (
            <main className="relative min-w-0 flex-1 overflow-y-auto">
              {carpeta === "resumen" ? <Resumen /> : <Cobertura />}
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
      </div>
    </Ctx.Provider>
  );
}

const CARPETAS: { id: Carpeta; nombre: string; icono: React.ElementType }[] = [
  { id: "resumen", nombre: "Resumen", icono: LayoutList },
  { id: "novedades", nombre: "Novedades", icono: Inbox },
  { id: "expedientes", nombre: "Expedientes", icono: FolderLock },
  { id: "solicitudes", nombre: "Solicitudes", icono: Send },
  { id: "agenda", nombre: "Agenda", icono: CalendarDays },
  { id: "procesos", nombre: "Procesos", icono: FileText },
  { id: "cobertura", nombre: "Cobertura", icono: ShieldCheck },
];

function Navegacion({ carpeta, conteos, irA }: { carpeta: Carpeta; conteos: Record<Carpeta, number>; irA: (c: Carpeta) => void }) {
  return (
    <nav className="flex h-full flex-col justify-between p-3">
      <ul className="space-y-0.5">
        {CARPETAS.map(({ id, nombre, icono: Icono }) => {
          const activa = carpeta === id;
          const n = conteos[id];
          const destacar = id === "novedades" || id === "expedientes" || id === "cobertura";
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
