import type { Novedad, Proceso, Tarea } from "./data";

/**
 * Estado operativo de cada proceso, pensado para el litigante: qué le toca hacer a él y qué está esperando.
 * Se deduce del NOMBRE de la última actuación que registró la fuente ("Auto admite demanda", "Al despacho para sentencia"…)
 * y de las tareas abiertas que el propio abogado anotó. Es metadato: nunca se lee la anotación ni el documento.
 * LitiGO no calcula términos: "notificación reciente" solo dice que el despacho decidió o publicó algo hace poco.
 * Si el backend llega a enviar `estadoProcesal` en el proceso, ese valor manda.
 */
export type EstadoProcesal = "notificado" | "impulso" | "despacho" | "secretaria" | "cerrado" | "sin_datos";

export const ESTADOS_PROCESALES: Record<EstadoProcesal, { nombre: string; corto: string; incluye: string }> = {
  notificado: {
    nombre: "Con notificación reciente · revisa si corre un término",
    corto: "Notificación reciente",
    incluye: "En los últimos 15 días el despacho dictó un auto, una providencia o publicó un estado o traslado. Puede estar corriendo un término: LitiGO no lo calcula.",
  },
  impulso: {
    nombre: "Pendiente de radicación o impulso",
    corto: "Pendiente de impulso",
    incluye: "Tienes tareas abiertas en el proceso (un memorial, una demanda o una solicitud de impulso por radicar) o el despacho requirió impulsarlo.",
  },
  despacho: {
    nombre: "Al despacho · esperando al juez",
    corto: "Al despacho",
    incluye: "El expediente está con el juez para decidir o dictar sentencia. Solo hay que monitorear.",
  },
  secretaria: {
    nombre: "En secretaría o trámite externo",
    corto: "En secretaría",
    incluye: "Espera una gestión administrativa: envío de notificaciones u oficios, respuesta de entidades, peritajes o fijación de fecha.",
  },
  cerrado: {
    nombre: "Suspendido o terminado",
    corto: "Suspendido / Terminado",
    incluye: "Pausado (por acuerdo, prejudicialidad o ley) o ya terminado y archivado.",
  },
  sin_datos: { nombre: "Sin actuaciones registradas", corto: "Sin actuaciones", incluye: "Las fuentes aún no traen actuaciones de este proceso: no se puede clasificar." },
};

/** Paleta validada (CVD y visión normal): rojo-naranja, ámbar, azul, celeste y verde. La leyenda siempre lleva nombre y número. */
export const COLOR_ESTADO: Record<EstadoProcesal, string> = {
  notificado: "#c2410c",
  impulso: "#d99a1e",
  despacho: "#2f5d9a",
  secretaria: "#3fa7d9",
  cerrado: "#3f8a5a",
  sin_datos: "#e5e8ec",
};
export const ORDEN_ESTADOS: EstadoProcesal[] = ["notificado", "impulso", "despacho", "secretaria", "cerrado", "sin_datos"];

/**
 * Lo que de verdad cierra el proceso. Se evitan los falsos positivos: "constancia de ejecutoria" de un auto,
 * "rechaza recurso", "archivo provisional" o "desarchivo" no terminan nada.
 */
const TERMINADO = /archivo definitivo|(?<!des)archiv(ado|ese|ar)\b|arch[ií]vese|terminaci[oó]n (del|de este) proceso|da por terminado|desistimiento(?! t[aá]cito)|aprueba (la )?(transacci[oó]n|conciliaci[oó]n)|conciliaci[oó]n aprobada|pago total|rechaza (la )?demanda|retiro de la demanda|devoluci[oó]n (a la )?entidad (de )?origen|remite .*corte constitucional/i;
const SUSPENDIDO = /suspen|interrup|prejudicialidad/i;
const IMPULSO = /requiere|requerimiento|desistimiento t[aá]cito|317/i;
const DESPACHO = /al despacho|para sentencia|para fallo|para decidir|pendiente de fijar|pasa al juez/i;
/** Decisiones o publicaciones del despacho (no los envíos de secretaría). */
const DECISION = /^(auto|providencia|sentencia|fallo)|\bauto\b|providencia|sentencia|estado|traslado|fijaci[oó]n en lista|admite|inadmite|decreta|niega|concede|resuelve|mandamiento/i;
const DIAS_RECIENTE = 15;

/** Lo que no describe el estado del proceso: avisos de la app, no actuaciones del despacho. */
const noCuenta = (n: Novedad) => n.tipo === "Expediente compartido";

export function ultimaActuacionDe(p: Proceso, novedades: Novedad[]): Novedad | undefined {
  return novedades
    .filter((n) => n.procesoId === p.id && !noCuenta(n))
    .reduce<Novedad | undefined>((ult, n) => (!ult || n.fecha >= ult.fecha ? n : ult), undefined);
}

const diaBogota = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const abierta = (t: Tarea) => t.estado === "pendiente" || t.estado === "en_curso";

/** Tareas de espera: no hay nada que hacer, solo esperar al despacho. No se ponen "en curso". */
export const esEspera = (t: Pick<Tarea, "tipo">) => t.tipo === "despacho" || t.tipo === "cerrado";

/**
 * La primera decisión del despacho (auto, providencia, estado, cierre) con fecha oficial posterior al día
 * en que se creó la tarea. Para una tarea de espera es "llegó respuesta". Lo que radican las partes no cuenta.
 */
export function respuestaPara(t: Tarea, novedades: Novedad[]): Novedad | undefined {
  const desde = diaBogota(t.creada);
  return novedades
    .filter((n) => n.procesoId === t.procesoId && !noCuenta(n) && n.fecha.slice(0, 10) > desde && cambiaEstado(n))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
}

/** Estado deducido solo de las actuaciones. */
function deducido(p: Proceso, novedades: Novedad[], conTareas: boolean): { estado: EstadoProcesal; por?: Novedad; terminado?: boolean } {
  const ult = ultimaActuacionDe(p, novedades);
  const t = ult?.titulo ?? "";
  if (ult && TERMINADO.test(t)) return { estado: "cerrado", por: ult, terminado: true };
  if (ult && SUSPENDIDO.test(t)) return { estado: "cerrado", por: ult };
  const reciente = ult && (Date.now() - +new Date(ult.fecha)) / 86400000 <= DIAS_RECIENTE;
  if (ult && reciente && DECISION.test(t) && !DESPACHO.test(t)) return { estado: "notificado", por: ult };
  if (conTareas || (ult && IMPULSO.test(t))) return { estado: "impulso", por: ult };
  if (!ult) return { estado: "sin_datos" };
  if (DESPACHO.test(t)) return { estado: "despacho", por: ult };
  return { estado: "secretaria", por: ult };
}

/** ¿Esta actuación cambia el estado del proceso? Las de secretaría (oficios, constancias) no le ganan a una tarea. */
function cambiaEstado(n: Novedad) {
  return TERMINADO.test(n.titulo) || SUSPENDIDO.test(n.titulo) || (DECISION.test(n.titulo) && !DESPACHO.test(n.titulo));
}

export function clasificar(
  p: Proceso & { estadoProcesal?: EstadoProcesal },
  novedades: Novedad[],
  tareas: Tarea[] = []
): { estado: EstadoProcesal; por?: Novedad; porTarea?: Tarea; terminado?: boolean; superada?: Tarea } {
  if (p.estadoProcesal) return { estado: p.estadoProcesal };
  const abiertas = tareas.filter((x) => x.procesoId === p.id && abierta(x));
  // Lo que declara el abogado al crear una tarea manda sobre lo deducido: la más reciente de las abiertas...
  const declarada = abiertas.filter((x) => x.tipo).sort((a, b) => b.creada.localeCompare(a.creada))[0];
  if (declarada?.tipo) {
    // ...salvo que después el despacho haya decidido algo: lo nuevo del despacho le gana a lo declarado antes.
    const ult = ultimaActuacionDe(p, novedades);
    const nueva = ult && ult.fecha.slice(0, 10) > diaBogota(declarada.creada) && cambiaEstado(ult);
    if (!nueva) return { estado: declarada.tipo, porTarea: declarada, por: ult };
    return { ...deducido(p, novedades, false), superada: declarada };
  }
  return deducido(p, novedades, abiertas.length > 0);
}
