import type { Novedad, Proceso } from "./data";

/**
 * Estado procesal para el tablero gerencial. Se deduce del NOMBRE de la última actuación que registró la fuente
 * ("Auto admite demanda", "Al despacho para sentencia", "Mandamiento de pago"…). Es metadato: nunca se lee la anotación.
 * Si el backend llega a enviar `estadoProcesal` en el proceso, ese valor manda.
 */
export type EstadoProcesal = "tramite" | "despacho" | "ejecucion" | "alerta" | "terminado" | "sin_datos";

export const ESTADOS_PROCESALES: Record<EstadoProcesal, { nombre: string; corto: string; incluye: string }> = {
  tramite: { nombre: "En trámite / Activos", corto: "En trámite", incluye: "Admisión, notificaciones, contestación, traslados, pruebas, audiencias y alegatos." },
  despacho: { nombre: "Al despacho / Pendientes de pronunciamiento", corto: "Al despacho", incluye: "La firma ya cumplió su carga: espera auto, fecha de audiencia o sentencia." },
  ejecucion: { nombre: "En ejecución / Cobro / Cumplimiento", corto: "En ejecución", incluye: "Mandamiento de pago, medidas cautelares, liquidación, avalúo y remate, desacato." },
  alerta: { nombre: "Suspendidos / Inactivos / Con requerimiento", corto: "Con alerta", incluye: "Suspensión o interrupción, requerimiento previo a desistimiento tácito (art. 317 CGP), recurso pendiente de envío." },
  terminado: { nombre: "Terminados / Archivados", corto: "Terminados", incluye: "Sentencia ejecutoriada, conciliación, transacción, desistimiento, pago total, archivo o devolución del expediente." },
  sin_datos: { nombre: "Sin actuaciones registradas", corto: "Sin actuaciones", incluye: "Las fuentes aún no traen actuaciones de este proceso: no se puede clasificar." },
};

/** Reglas en orden de prioridad: la primera que coincide decide. */
const REGLAS: [EstadoProcesal, RegExp][] = [
  ["terminado", /archiv|terminaci[oó]n|desistimiento(?! t[aá]cito)|transacci[oó]n|conciliaci[oó]n aprobada|pago total|rechaza|retiro de la demanda|devoluci[oó]n (a la )?entidad (de )?origen|remite .*corte constitucional|ejecutoria/i],
  ["alerta", /suspen|interrup|requiere|requerimiento|desistimiento t[aá]cito|317|prejudicialidad/i],
  ["ejecucion", /mandamiento|embargo|secuestro|medida(s)? cautelar|liquidaci[oó]n|aval[uú]o|remate|desacato|incidente de cumplimiento|ejecuci[oó]n/i],
  ["despacho", /al despacho|para sentencia|para fallo|para decidir|pendiente de fijar/i],
];

/** Lo que no describe el estado del proceso: avisos de la app, no actuaciones del despacho. */
const noCuenta = (n: Novedad) => n.tipo === "Expediente compartido";

export function ultimaActuacionDe(p: Proceso, novedades: Novedad[]): Novedad | undefined {
  return novedades
    .filter((n) => n.procesoId === p.id && !noCuenta(n))
    .reduce<Novedad | undefined>((ult, n) => (!ult || n.fecha >= ult.fecha ? n : ult), undefined);
}

export function clasificar(p: Proceso & { estadoProcesal?: EstadoProcesal }, novedades: Novedad[]): { estado: EstadoProcesal; por?: Novedad } {
  if (p.estadoProcesal) return { estado: p.estadoProcesal };
  const ult = ultimaActuacionDe(p, novedades);
  if (!ult) return { estado: "sin_datos" };
  const regla = REGLAS.find(([, re]) => re.test(ult.titulo));
  return { estado: regla ? regla[0] : "tramite", por: ult };
}
