// Contrato con la API del backend (docs/README-backend.md) y utilidades de formato.
// Solo metadatos: radicado, despacho, enlace, fechas y estado. Ningún contenido de expedientes.

export type Fuente = "CPNU" | "SAMAI" | "Publicaciones Procesales" | "Correo inscrito" | "Consejo de Estado (simulado)" | "Registrada por ti";
export type Jurisdiccion = "Contencioso administrativo" | "Civil" | "Laboral" | "Familia" | "Penal" | "Otra";
export type EstadoAcceso = "vigente" | "sin_vencimiento" | "por_vencer" | "vencido" | "sin_acceso";
export type TipoNovedad = "Auto" | "Estado" | "Actuación" | "Providencia" | "Oficio" | "Memorial" | "Expediente compartido" | "Citación";

export interface Proceso {
  id: string; // el mismo radicado
  radicado: string; // 23 dígitos
  despacho: string;
  correoDespacho: string; // "" si el directorio de la Rama no lo trae
  ciudad: string; // "" si no se conoce
  jurisdiccion: Jurisdiccion;
  clase: string;
  reserva?: boolean;
  fuente: Fuente;
  /** Dónde se pide un nuevo acceso. Por defecto: SAMAI si el proceso es de SAMAI; si no, correo al despacho. */
  canalAcceso?: "correo" | "samai";
  acceso: {
    estado: EstadoAcceso;
    vence?: string; // ISO
    compartido?: string; // ISO, fecha del correo del despacho
    enlace?: string; // enlace del expediente que llegó en ese correo
    /** Dónde está el expediente. SIUGJ no se incluye: el reto lo deja por fuera. */
    sistema?: SistemaExpediente;
    /** Id del enlace que se muestra. */
    idAcceso?: string;
    /** El enlace lo registró el abogado (no llegó por el buzón): se puede quitar. */
    registradoPorUsted?: boolean;
  };
  /** Cuándo confirmó el abogado que pidió un nuevo acceso. Vuelve a null cuando llega el enlace. */
  solicitudAcceso: string | null;
  /** El abogado lo marcó con estrella para verlo primero. */
  destacado?: boolean;
  /** En qué va: última decisión y si está al despacho. No llega en procesos con reserva ni sin esas actuaciones. */
  hito?: HitoProceso;
}

/**
 * Hitos del proceso según las actuaciones oficiales. No es una etapa procesal.
 * `alDespacho.dias` son días calendario desde que pasó al despacho: un conteo informativo, no un término.
 */
export interface HitoProceso {
  ultimaDecision?: { nombre: string; fecha: string; enlace?: string }; // fecha ISO
  alDespacho?: { desde: string; dias: number }; // desde: ISO
}

export interface Novedad {
  id: string;
  procesoId: string;
  tipo: TipoNovedad;
  titulo: string; // tipo de actuación tal como lo registró la fuente, sin la anotación
  resumen: string; // igual a titulo
  fecha: string; // fecha oficial de la actuación. No trae hora: llega como 00:00
  fuente: Fuente;
  url: string;
  leida: boolean;
  /** El abogado ya la dio por revisada y la quitó de la lista. */
  archivada: boolean;
  /** Dirigida al abogado: llegó a su correo de notificaciones o la anotación lo nombra. */
  paraTi?: boolean;
  /** Otras fuentes donde aparece la misma actuación (se unen en un solo registro). */
  tambienEn?: Fuente[];
  /** Enlace que traía el correo de notificación. Solo páginas oficiales de la Rama; si falta, el botón no sale. */
  enlaceCorreo?: string;
  /** Documento de la actuación: enlace al PDF público o, si no lo hay, a la página de la fuente. */
  documento?: { nombre: string; estado: "enlace"; origen: Fuente; url: string; enlaces: string[] };
  /** Fechas que registró el despacho. Se muestran tal cual: la app no calcula términos. */
  terminoRegistrado?: { inicio: string; fin: string; nota: string };
  /** Decisiones: el estado que la notificó. Sin número, el enlace lleva a la búsqueda oficial de ese día. */
  estadoNotificacion?: { fecha: string; numero?: string; enlace: string };
  /** Decisiones: el PDF de la providencia en la fuente oficial. Nunca se muestra el nombre del archivo. */
  providencia?: { fecha: string; enlace: string; fuente: "publicaciones" | "cpnu" };
  /** Llegó por correo: el correo en Gmail y respuestas de trámite (borradores que el abogado envía; la app no envía). */
  respuestaCorreo?: { enGmail: string | null; borradores: BorradorRespuesta[] };
}

/** Borrador de respuesta de trámite: plantilla con lo que consta y lo desconocido entre [corchetes]. */
export interface BorradorRespuesta {
  accion: "confirmar_recibo" | "confirmar_asistencia" | "pedir_enlace_audiencia" | "pedir_enlace_expediente" | "enviar_datos_contacto";
  titulo: string;
  para: string;
  asunto: string;
  cuerpo: string;
  faltan: string[];
  gmail: string;
  mailto: string;
}

/**
 * Flujo simplificado de una solicitud: radicada → en revisión → tramitada.
 * Las fuentes informan cinco etapas; "recibida" e "incorporada" se cuentan como "en revisión".
 */
/** Las cinco etapas que pide el reto para seguir un memorial. */
export const ETAPAS = ["Radicada", "Recibida", "Incorporada", "En revisión", "Tramitada"] as const;

export interface Solicitud {
  id: string;
  procesoId: string;
  asunto: string;
  etapa: number; // índice en ETAPAS
  historial: (string | null)[]; // fecha de cada etapa alcanzada; null si la fuente no la registró
  canal: Fuente; // fuente que la registró
  /** La etapa se dedujo de otra actuación del proceso, no la informó la fuente. */
  inferida: boolean;
  /** Decisiones registradas después del memorial y antes del siguiente (máx. 3). Ausente: no se pudo ubicar; []: no hay. */
  decisionesPosteriores?: DecisionPosterior[];
}

/** Solo el tipo de actuación, la fecha (ISO) y el enlace oficial. Informativo: no dice que resolvió el memorial. */
export interface DecisionPosterior {
  nombre: string;
  fecha: string;
  enlace?: string;
}

export type EstadoTarea = "pendiente" | "en_curso" | "cumplida" | "descartada";
/** En qué estado operativo deja el proceso la tarea, según lo declara el abogado (ver estado-procesal.ts). */
export type TipoTarea = "notificado" | "impulso" | "despacho" | "secretaria" | "cerrado";
/** Tarea que el abogado se pone sobre un proceso. "vence" la elige él: la app no calcula términos. */
export interface Tarea {
  id: string;
  procesoId: string;
  titulo: string;
  tipo: TipoTarea | null;
  nota: string | null;
  vence: string | null; // YYYY-MM-DD
  estado: EstadoTarea;
  creada: string;
  actualizada: string;
  historial: { estado: EstadoTarea | "editada"; fecha: string }[];
}

export interface Audiencia {
  id: string;
  procesoId: string;
  tipo: string;
  fecha: string;
  modalidad: "Virtual" | "Presencial" | "Sin confirmar";
  lugar: string; // enlace de la sala o texto
  fuente: Fuente;
}

export interface Usuario {
  nombre: string; // "" si no se conoce
  correo: string;
  tarjeta: string | null;
}

// ---------- utilidades ----------

export const ahora = () => new Date();

/** La API simulada del Consejo de Estado entrega lo mismo que SAMAI: etapas de memoriales y acceso por su ventanilla. */
const esSamai = (f: Fuente) => f === "SAMAI" || f === "Consejo de Estado (simulado)";

export const URL_FUENTE: Partial<Record<Fuente, string>> = {
  CPNU: "https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion",
  SAMAI: "https://samai.consejodeestado.gov.co/",
  "Consejo de Estado (simulado)": "https://samai.consejodeestado.gov.co/",
  "Publicaciones Procesales": "https://publicacionesprocesales.ramajudicial.gov.co/",
};

/** Nombre corto para etiquetas y botones. */
export const nombreFuente = (f: Fuente) => (f === "Publicaciones Procesales" ? "Publicaciones" : f);

/** Cómo llamar al usuario: las dos primeras palabras de su nombre o, si no se conoce, su correo. */
export const nombreCorto = (u: Usuario) => u.nombre.split(" ").slice(0, 2).join(" ") || u.correo;

/** Canal para pedir un nuevo acceso: en SAMAI se pide en su ventanilla; en lo demás, por correo al despacho. */
export const canalAcceso = (p: Proceso) => p.canalAcceso ?? (esSamai(p.fuente) ? "samai" : "correo");

/**
 * Dónde está el expediente: el SGDE en la jurisdicción ordinaria, SAMAI en lo contencioso administrativo,
 * o la nube del juzgado (OneDrive) en los despachos que aún comparten por ahí.
 */
export type SistemaExpediente = "sgde" | "samai" | "onedrive";
export const NOMBRE_SISTEMA: Record<SistemaExpediente, string> = { sgde: "SGDE", samai: "SAMAI", onedrive: "OneDrive del juzgado" };
export function sistemaExpediente(p: Proceso): SistemaExpediente {
  if (p.acceso.sistema) return p.acceso.sistema;
  if (/onedrive|sharepoint|1drv\.ms/i.test(p.acceso.enlace ?? "")) return "onedrive";
  return canalAcceso(p) === "samai" ? "samai" : "sgde";
}

/** Las etapas de un memorial solo se conocen en los procesos de SAMAI. */
export const tieneEtapas = (p: Proceso) => esSamai(p.fuente);
/** Una solicitud registrada por el abogado trae la etapa que él indicó, aunque el proceso no sea de SAMAI. */
export const solicitudConEtapas = (s: Solicitud, p: Proceso) => tieneEtapas(p) || s.canal === "Registrada por ti";

// La fuente puede no registrar alguna etapa: se usa la primera o la última fecha que sí existe.
const fechas = (s: Solicitud) => s.historial.filter((f) => f !== null);
export const primeraFecha = (s: Solicitud) => fechas(s)[0];
export const ultimaFecha = (s: Solicitud) => fechas(s).at(-1)!;

export const textoModalidad = (a: Audiencia) => (a.modalidad === "Sin confirmar" ? "Modalidad sin confirmar" : a.modalidad);

export function formatoRadicado(r: string) {
  // 11001-33-36-035-2024-00123-00
  return `${r.slice(0, 5)}-${r.slice(5, 7)}-${r.slice(7, 9)}-${r.slice(9, 12)}-${r.slice(12, 16)}-${r.slice(16, 21)}-${r.slice(21, 23)}`;
}

const TZ = "America/Bogota";

export function fechaCorta(iso: string) {
  const d = new Date(iso);
  const dias = diasHasta(iso);
  // Las fuentes judiciales solo dan la fecha, que llega como medianoche: no es una hora real.
  if (dias === 0) return +d === diaLocal(d) + 5 * 3600000 ? "Hoy" : hora(iso);
  if (dias === -1) return "Ayer";
  return diaMes(iso);
}

export function fechaLarga(iso: string, conHora = true) {
  return new Date(iso).toLocaleString("es-CO", {
    timeZone: TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(conHora ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function hora(iso: string) {
  return new Date(iso).toLocaleTimeString("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

const diaLocal = (d: Date) => new Date(d.toLocaleDateString("en-CA", { timeZone: TZ }) + "T00:00:00Z").getTime();

/** Diferencia en días calendario (hora de Bogotá) entre hoy y la fecha dada. */
export function diasHasta(iso: string) {
  return Math.round((diaLocal(new Date(iso)) - diaLocal(ahora())) / 86400000);
}

/** "5 de dic"; con el año si no es el actual. */
export function diaMes(iso: string) {
  const anio = (d: Date) => d.toLocaleDateString("es-CO", { timeZone: TZ, year: "numeric" });
  const d = new Date(iso);
  return d.toLocaleDateString("es-CO", { timeZone: TZ, day: "numeric", month: "short", ...(anio(d) !== anio(ahora()) && { year: "numeric" }) });
}

export function textoAcceso(p: Proceso) {
  const { estado, vence } = p.acceso;
  if (estado === "sin_acceso") return "Sin acceso";
  if (estado === "sin_vencimiento" || !vence) return "Sin fecha de vencimiento";
  const d = diasHasta(vence);
  if (estado === "vencido") return `Venció el ${diaMes(vence)}`;
  if (estado === "por_vencer") return d <= 0 ? "Vence hoy" : d === 1 ? "Vence mañana" : `Vence en ${d} días`;
  return `Vigente hasta el ${diaMes(vence)}`;
}

export const ORDEN_ACCESO: Record<EstadoAcceso, number> = { vencido: 0, por_vencer: 1, sin_acceso: 2, vigente: 3, sin_vencimiento: 4 };

// ---------- Seguimiento automatizado: cobertura por proceso y por fuente ----------

export type Medio = "cpnu" | "samai" | "pub" | "sgde" | "od" | "tyba" | "j21";
export type EstadoMedio = "ok" | "fallo" | "pend" | "tuyo" | "falta" | "na";

export const MEDIOS: { id: Medio; nombre: string; corto: string; como: string }[] = [
  { id: "cpnu", nombre: "CPNU", corto: "CPNU", como: "API pública de la Rama Judicial" },
  { id: "samai", nombre: "SAMAI", corto: "SAMAI", como: "Datos de SAMAI y API simulada del Consejo de Estado" },
  { id: "pub", nombre: "Publicaciones Procesales", corto: "Publicaciones", como: "Consulta web programada por despacho" },
  { id: "sgde", nombre: "Expediente SGDE", corto: "SGDE", como: "No entramos: solo organizamos el enlace que llega a tu correo" },
  { id: "od", nombre: "OneDrive del juzgado", corto: "OneDrive", como: "No se consulta" },
  { id: "tyba", nombre: "TYBA", corto: "TYBA", como: "No se consulta (verificación anti robot)" },
  { id: "j21", nombre: "Justicia XXI", corto: "Justicia XXI", como: "No se consulta (verificación anti robot)" },
];

export const ESTADOS_MEDIO: Record<EstadoMedio, { nombre: string; texto: string }> = {
  ok: { nombre: "Revisado hoy", texto: "Revisado" },
  fallo: { nombre: "Falló, entra al reintento", texto: "Falló" },
  pend: { nombre: "Pendiente de consultar", texto: "Pendiente" },
  tuyo: { nombre: "Requiere tu acción", texto: "Tu acción" },
  falta: { nombre: "Sin acceso a este medio", texto: "Sin acceso" },
  na: { nombre: "No aplica", texto: "No aplica" },
};

export interface ResultadoMedio {
  estado: EstadoMedio;
  /** Lo que dejó la consulta. */
  filas?: string;
  nota?: string;
}

/** Por id de proceso. */
export type Cobertura = Record<string, Record<Medio, ResultadoMedio>>;

// El SGDE no cuenta: no entramos al expediente. OneDrive, TYBA y Justicia XXI no aplican.
const MEDIOS_PRINCIPALES: Medio[] = ["cpnu", "samai", "pub"];

/** Un proceso queda cubierto si al menos una fuente principal lo revisó hoy con datos. */
export const cubierto = (c?: Cobertura[string]) => !!c && MEDIOS_PRINCIPALES.some((m) => c[m].estado === "ok");

/** Nunca "sin novedades" cuando no se revisó: se dice por qué falta. */
export function resultadoCobertura(c: Cobertura[string]) {
  if (cubierto(c)) return "Cubierto";
  const estados = MEDIOS_PRINCIPALES.map((m) => c[m].estado);
  if (estados.includes("pend")) return "Revisando";
  return estados.includes("fallo") ? "Hoy no se revisó" : "Ninguna fuente pública lo tiene";
}

export interface Corrida {
  id: string;
  inicio: string;
  modo: "Completa" | "Reintento" | "Tarde" | "Manual" | "Ingreso";
  estado: "corriendo" | "terminada" | "fallida";
  duracion: string; // "" mientras corre
  revisados: number;
  total: number;
  fallos: number;
  quien: string;
}

export const HORARIO = [
  { hora: "8:30 a. m.", modo: "Corrida completa" },
  { hora: "10:45 a. m.", modo: "Reintento de lo que falló" },
  { hora: "1:45 p. m.", modo: "Pasada de la tarde" },
];
