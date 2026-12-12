// Datos simulados para el prototipo. Solo metadatos: radicado, despacho, enlace,
// fechas y estado. Ningún contenido de expedientes. Todos los nombres son ficticios.

export type Fuente = "CPNU" | "SAMAI" | "Publicaciones Procesales" | "Correo inscrito";
export type Jurisdiccion = "Contencioso administrativo" | "Civil" | "Laboral" | "Familia" | "Penal";
export type EstadoAcceso = "vigente" | "sin_vencimiento" | "por_vencer" | "vencido" | "sin_acceso";
export type TipoNovedad = "Auto" | "Estado" | "Actuación" | "Providencia" | "Oficio" | "Memorial" | "Expediente compartido" | "Citación";

export interface Proceso {
  id: string;
  radicado: string; // 23 dígitos
  despacho: string;
  correoDespacho: string;
  ciudad: string;
  jurisdiccion: Jurisdiccion;
  clase: string;
  /** No se muestran: traen nombres de personas y el reto solo permite metadatos. */
  demandante?: string;
  demandado?: string;
  reserva?: boolean;
  fuente: Fuente;
  /** Dónde se pide un nuevo acceso. Por defecto: SAMAI si el proceso es de SAMAI; si no, correo al despacho. */
  canalAcceso?: "correo" | "samai" | "siugj";
  acceso: {
    estado: EstadoAcceso;
    vence?: string; // ISO
    compartido?: string; // ISO, fecha del correo del despacho
  };
}

export interface Novedad {
  id: string;
  procesoId: string;
  tipo: TipoNovedad;
  titulo: string;
  resumen: string;
  fecha: string; // fecha oficial de la actuación
  fuente: Fuente;
  url: string;
  leida: boolean;
  /** Otras fuentes donde aparece la misma actuación (se unen en un solo registro). */
  tambienEn?: Fuente[];
  /** Documento de la actuación: guardado, con enlace público o pendiente de leer. */
  documento?: { nombre: string; estado: "guardado" | "enlace" | "pendiente"; origen: string };
  /** Resumen automático de una frase. Informativo: no calcula términos ni recomienda. */
  resumenIA?: string;
}

export const ETAPAS = ["Radicada", "Recibida", "Incorporada", "En revisión", "Tramitada"] as const;

export interface Solicitud {
  id: string;
  procesoId: string;
  asunto: string;
  etapa: number; // índice en ETAPAS
  historial: string[]; // fecha de cada etapa alcanzada
  canal: string;
}

export interface Audiencia {
  id: string;
  procesoId: string;
  tipo: string;
  fecha: string;
  modalidad: "Virtual" | "Presencial";
  lugar: string;
  fuente: Fuente;
}

export const USUARIO = {
  nombre: "Laura Restrepo Gómez",
  correo: "laura.restrepo@ejemplo.com.co",
  tarjeta: "T.P. 245.118",
};

// "Ahora" fijo para que la demo sea reproducible.
export const AHORA = new Date("2026-12-12T08:05:00-05:00");
export const ULTIMA_REVISION = new Date("2026-12-11T18:12:00-05:00");
export const ULTIMA_SINCRONIZACION = new Date("2026-12-12T07:50:00-05:00");

const URL_CPNU = "https://consultaprocesos.ramajudicial.gov.co/Procesos/NumeroRadicacion";
const URL_SAMAI = "https://samai.consejodeestado.gov.co/";
const URL_PUB = "https://publicacionesprocesales.ramajudicial.gov.co/";

export const PROCESOS: Proceso[] = [
  { id: "p1", radicado: "11001333603520240012300", despacho: "Juzgado 35 Administrativo de Bogotá", correoDespacho: "j35admbta@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Contencioso administrativo", clase: "Nulidad y restablecimiento del derecho", demandante: "Inversiones Altamar S.A.S.", demandado: "Distrito Capital – Secretaría de Hacienda", fuente: "SAMAI", acceso: { estado: "vencido", vence: "2026-12-09T23:59:00-05:00", compartido: "2026-11-24T10:14:00-05:00" } },
  { id: "p2", radicado: "05001333301220230045600", despacho: "Juzgado 12 Administrativo de Medellín", correoDespacho: "j12admmed@cendoj.ramajudicial.gov.co", ciudad: "Medellín", jurisdiccion: "Contencioso administrativo", clase: "Reparación directa", demandante: "Familia Ortiz Cárdenas", demandado: "Nación – Ministerio de Transporte", fuente: "SAMAI", acceso: { estado: "por_vencer", vence: "2026-12-14T23:59:00-05:00", compartido: "2026-11-29T09:02:00-05:00" } },
  { id: "p3", radicado: "25000234100020250031200", despacho: "Tribunal Administrativo de Cundinamarca · Sección Primera", correoDespacho: "s01des04tadmincdm@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Contencioso administrativo", clase: "Nulidad", demandante: "Corporación Cívica Sabana", demandado: "Municipio de Chía", fuente: "SAMAI", acceso: { estado: "vigente", vence: "2027-01-10T23:59:00-05:00", compartido: "2026-12-10T15:40:00-05:00" } },
  { id: "p4", radicado: "11001032500020240078900", despacho: "Consejo de Estado · Sección Segunda", correoDespacho: "secgeneral@consejodeestado.gov.co", ciudad: "Bogotá", jurisdiccion: "Contencioso administrativo", clase: "Nulidad y restablecimiento del derecho", demandante: "Marta Lucía Herrera Ruiz", demandado: "UGPP", fuente: "SAMAI", acceso: { estado: "vigente", vence: "2027-02-01T23:59:00-05:00", compartido: "2026-11-02T08:30:00-05:00" } },
  { id: "p5", radicado: "76001310300520240021000", despacho: "Juzgado 5 Civil del Circuito de Cali", correoDespacho: "j05cccali@cendoj.ramajudicial.gov.co", ciudad: "Cali", jurisdiccion: "Civil", clase: "Verbal de responsabilidad civil", demandante: "Transportes del Valle S.A.", demandado: "Aseguradora Pacífico S.A.", fuente: "CPNU", acceso: { estado: "vigente", vence: "2026-12-28T23:59:00-05:00", compartido: "2026-12-01T11:20:00-05:00" } },
  { id: "p6", radicado: "11001310303120230064500", despacho: "Juzgado 31 Civil del Circuito de Bogotá", correoDespacho: "j31cctobta@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Civil", clase: "Ejecutivo", demandante: "Banco Andino S.A.", demandado: "Comercializadora Rosales Ltda.", fuente: "CPNU", acceso: { estado: "por_vencer", vence: "2026-12-13T23:59:00-05:00", compartido: "2026-11-28T16:05:00-05:00" } },
  { id: "p7", radicado: "08001310500420250011700", despacho: "Juzgado 4 Laboral del Circuito de Barranquilla", correoDespacho: "j04lcbquilla@cendoj.ramajudicial.gov.co", ciudad: "Barranquilla", jurisdiccion: "Laboral", clase: "Ordinario laboral de primera instancia", demandante: "Jorge Méndez Pardo", demandado: "Puertos del Caribe S.A.", fuente: "CPNU", acceso: { estado: "sin_acceso" } },
  { id: "p8", radicado: "68001400300920240033400", despacho: "Juzgado 9 Civil Municipal de Bucaramanga", correoDespacho: "j09cmbuc@cendoj.ramajudicial.gov.co", ciudad: "Bucaramanga", jurisdiccion: "Civil", clase: "Ejecutivo singular", demandante: "Cooperativa Santandereana", demandado: "Andrés Felipe Rueda", fuente: "CPNU", acceso: { estado: "vigente", vence: "2027-01-05T23:59:00-05:00", compartido: "2026-12-04T09:00:00-05:00" } },
  { id: "p9", radicado: "11001310501820240089000", despacho: "Juzgado 18 Laboral del Circuito de Bogotá", correoDespacho: "j18lctobta@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Laboral", clase: "Ordinario laboral de primera instancia", demandante: "Sandra Milena Torres", demandado: "Servicios Integrales Andinos S.A.S.", fuente: "CPNU", acceso: { estado: "vencido", vence: "2026-12-05T23:59:00-05:00", compartido: "2026-11-20T14:12:00-05:00" } },
  { id: "p10", radicado: "17001333300220250004500", despacho: "Juzgado 2 Administrativo de Manizales", correoDespacho: "j02admmzl@cendoj.ramajudicial.gov.co", ciudad: "Manizales", jurisdiccion: "Contencioso administrativo", clase: "Reparación directa", demandante: "Héctor Giraldo Zuluaga", demandado: "Departamento de Caldas", fuente: "SAMAI", acceso: { estado: "vigente", vence: "2027-01-15T23:59:00-05:00", compartido: "2026-12-03T10:45:00-05:00" } },
  { id: "p11", radicado: "25320408900120250007100", despacho: "Juzgado Promiscuo Municipal de Guaduas", correoDespacho: "j01prmpalguaduas@cendoj.ramajudicial.gov.co", ciudad: "Guaduas", jurisdiccion: "Civil", clase: "Verbal sumario", demandante: "Agropecuaria La Esperanza S.A.S.", demandado: "Rafael Antonio Murcia", fuente: "Publicaciones Procesales", acceso: { estado: "vigente", vence: "2026-12-30T23:59:00-05:00", compartido: "2026-12-02T08:15:00-05:00" } },
  { id: "p12", radicado: "11001311001220250002300", despacho: "Juzgado 12 de Familia de Bogotá", correoDespacho: "flia12bt@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Familia", clase: "Proceso con reserva", demandante: "Reservado", demandado: "Reservado", reserva: true, fuente: "Correo inscrito", acceso: { estado: "vigente", vence: "2026-12-26T23:59:00-05:00", compartido: "2026-12-06T09:30:00-05:00" } },
  { id: "p13", radicado: "25000233600020240052100", despacho: "Tribunal Administrativo de Cundinamarca · Sección Tercera", correoDespacho: "s03des07tadmincdm@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Contencioso administrativo", clase: "Controversias contractuales", demandante: "Consorcio Vías del Centro", demandado: "Instituto de Infraestructura Vial", fuente: "SAMAI", acceso: { estado: "por_vencer", vence: "2026-12-15T23:59:00-05:00", compartido: "2026-11-30T12:00:00-05:00" } },
  { id: "p14", radicado: "11001400304520250019900", despacho: "Juzgado 45 Civil Municipal de Bogotá", correoDespacho: "cmpl45bt@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Civil", clase: "Ejecutivo singular", demandante: "Inmobiliaria Usaquén S.A.S.", demandado: "Camilo Ernesto Vargas", fuente: "CPNU", acceso: { estado: "vigente", vence: "2027-01-11T23:59:00-05:00", compartido: "2026-12-12T07:41:00-05:00" } },
  { id: "p15", radicado: "63001333300320240018800", despacho: "Juzgado 3 Administrativo de Armenia", correoDespacho: "j03admarm@cendoj.ramajudicial.gov.co", ciudad: "Armenia", jurisdiccion: "Contencioso administrativo", clase: "Nulidad y restablecimiento del derecho", demandante: "Luz Dary Castaño", demandado: "Municipio de Armenia", fuente: "SAMAI", acceso: { estado: "vigente", vence: "2027-01-20T23:59:00-05:00", compartido: "2026-11-15T09:10:00-05:00" } },
  { id: "p16", radicado: "05001310501020250003600", despacho: "Juzgado 10 Laboral del Circuito de Medellín", correoDespacho: "j10labmed@cendoj.ramajudicial.gov.co", ciudad: "Medellín", jurisdiccion: "Laboral", clase: "Ordinario laboral de primera instancia", demandante: "Ana María Restrepo Vélez", demandado: "Textiles de Antioquia S.A.", fuente: "CPNU", acceso: { estado: "vigente", vence: "2027-01-08T23:59:00-05:00", compartido: "2026-12-05T13:25:00-05:00" } },
  { id: "p17", radicado: "13001333300620240027700", despacho: "Juzgado 6 Administrativo de Cartagena", correoDespacho: "j06admcgena@cendoj.ramajudicial.gov.co", ciudad: "Cartagena", jurisdiccion: "Contencioso administrativo", clase: "Reparación directa", demandante: "Pescadores Unidos de Bocagrande", demandado: "Distrito de Cartagena", fuente: "SAMAI", acceso: { estado: "sin_acceso" } },
  { id: "p18", radicado: "11001310300820220055500", despacho: "Juzgado 8 Civil del Circuito de Bogotá", correoDespacho: "j08cctobta@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Civil", clase: "Verbal", demandante: "Constructora Montebello S.A.", demandado: "Edificio Torres del Parque P.H.", fuente: "CPNU", acceso: { estado: "vigente", vence: "2026-12-22T23:59:00-05:00", compartido: "2026-11-22T10:00:00-05:00" } },
  { id: "p19", radicado: "66001310500220250008800", despacho: "Juzgado 2 Laboral del Circuito de Pereira", correoDespacho: "j02lcper@cendoj.ramajudicial.gov.co", ciudad: "Pereira", jurisdiccion: "Laboral", clase: "Ordinario laboral de primera instancia", demandante: "Óscar Iván Londoño", demandado: "Cafetera del Risaralda S.A.", fuente: "CPNU", acceso: { estado: "vigente", vence: "2027-01-18T23:59:00-05:00", compartido: "2026-12-07T08:50:00-05:00" } },
  { id: "p20", radicado: "11001032700020250010100", despacho: "Consejo de Estado · Sección Cuarta", correoDespacho: "secgeneral@consejodeestado.gov.co", ciudad: "Bogotá", jurisdiccion: "Contencioso administrativo", clase: "Nulidad (tributario)", demandante: "Asociación de Comerciantes del Centro", demandado: "DIAN", fuente: "SAMAI", acceso: { estado: "vigente", vence: "2027-02-10T23:59:00-05:00", compartido: "2026-11-10T11:00:00-05:00" } },
  { id: "p21", radicado: "11001600004920240123400", despacho: "Juzgado 4 Penal del Circuito con Función de Conocimiento de Bogotá", correoDespacho: "j04pccbt@cendoj.ramajudicial.gov.co", ciudad: "Bogotá", jurisdiccion: "Penal", clase: "Proceso penal (Ley 906 de 2004)", fuente: "CPNU", acceso: { estado: "sin_vencimiento", compartido: "2026-12-01T10:05:00-05:00" } },
];

export const NOVEDADES: Novedad[] = [
  { id: "n1", procesoId: "p14", tipo: "Expediente compartido", titulo: "El despacho te compartió el expediente", resumen: "Enlace del SGDE recibido en tu correo inscrito. Vigente hasta el 11 de enero de 2027.", fecha: "2026-12-12T07:41:00-05:00", fuente: "Correo inscrito", url: URL_CPNU, leida: false },
  { id: "n2", procesoId: "p3", tipo: "Auto", titulo: "Auto admite la demanda", resumen: "Registrado en SAMAI. Se ordena notificar a la entidad demandada.", fecha: "2026-12-11T16:20:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: false, tambienEn: ["Publicaciones Procesales"], documento: { nombre: "Auto_admite_2025-00312.pdf", estado: "guardado", origen: "Expediente SGDE" }, resumenIA: "El tribunal admite la demanda de nulidad y ordena notificar al Municipio de Chía." },
  { id: "n3", procesoId: "p5", tipo: "Auto", titulo: "Auto fija fecha de audiencia inicial", resumen: "Audiencia inicial (art. 372 CGP) fijada para el 20 de enero de 2027, 2:00 p. m.", fecha: "2026-12-11T15:02:00-05:00", fuente: "CPNU", url: URL_CPNU, leida: false, tambienEn: ["Publicaciones Procesales"], documento: { nombre: "20261211_Auto_fija_audiencia.pdf", estado: "guardado", origen: "CPNU (documento adjunto)" }, resumenIA: "El juzgado fija la audiencia inicial para el 20 de enero de 2027 a las 2:00 p. m." },
  { id: "n4", procesoId: "p11", tipo: "Estado", titulo: "Estado No. 087 · Auto requiere a la parte demandante", resumen: "Publicado en Publicaciones Procesales. Este despacho no registra actuaciones en la CPNU.", fecha: "2026-12-11T14:00:00-05:00", fuente: "Publicaciones Procesales", url: URL_PUB, leida: false, documento: { nombre: "Estado_087_2025-00071.pdf", estado: "enlace", origen: "Publicaciones Procesales (enlace público)" }, resumenIA: "El despacho requiere a la parte demandante dentro del proceso verbal sumario." },
  { id: "n5", procesoId: "p4", tipo: "Actuación", titulo: "Al despacho para fallo", resumen: "Registrado en SAMAI por la Secretaría de la Sección Segunda.", fecha: "2026-12-11T11:45:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: false },
  { id: "n6", procesoId: "p10", tipo: "Estado", titulo: "Notificación por estado · Auto corre traslado de excepciones", resumen: "Estado electrónico publicado por el despacho en SAMAI.", fecha: "2026-12-11T10:30:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: false, documento: { nombre: "Auto del 11 de diciembre", estado: "pendiente", origen: "Aún no está en la carpeta del juzgado ni en Publicaciones" } },
  { id: "n7", procesoId: "p1", tipo: "Memorial", titulo: "Memorial incorporado al expediente", resumen: "Tu solicitud de copias del 3 de diciembre fue incorporada.", fecha: "2026-12-11T09:12:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: false },
  { id: "n8", procesoId: "p7", tipo: "Oficio", titulo: "Oficio librado a Puertos del Caribe S.A.", resumen: "Oficio No. 1452 registrado en la CPNU.", fecha: "2026-12-11T08:40:00-05:00", fuente: "CPNU", url: URL_CPNU, leida: false },
  { id: "n9", procesoId: "p16", tipo: "Citación", titulo: "Citación a audiencia de conciliación", resumen: "Recibida en tu correo inscrito: 18 de diciembre, 9:00 a. m., virtual.", fecha: "2026-12-11T07:55:00-05:00", fuente: "Correo inscrito", url: URL_CPNU, leida: false },
  { id: "n10", procesoId: "p2", tipo: "Auto", titulo: "Auto decreta pruebas", resumen: "Registrado en SAMAI.", fecha: "2026-12-10T15:10:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: true },
  { id: "n11", procesoId: "p9", tipo: "Providencia", titulo: "Sentencia de primera instancia", resumen: "Registrada en la CPNU con documento adjunto.", fecha: "2026-12-09T17:30:00-05:00", fuente: "CPNU", url: URL_CPNU, leida: true, documento: { nombre: "Sentencia_2024-00890.pdf", estado: "guardado", origen: "CPNU (documento adjunto)" }, resumenIA: "El juzgado profiere sentencia de primera instancia." },
  { id: "n12", procesoId: "p13", tipo: "Actuación", titulo: "Reparto al despacho", resumen: "Asignado al despacho 07 de la Sección Tercera.", fecha: "2026-12-09T09:00:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: true },
  { id: "n13", procesoId: "p18", tipo: "Estado", titulo: "Fijación en lista · Traslado de recurso", resumen: "Publicado en Publicaciones Procesales.", fecha: "2026-12-08T08:00:00-05:00", fuente: "Publicaciones Procesales", url: URL_PUB, leida: true, tambienEn: ["CPNU"] },
  { id: "n14", procesoId: "p20", tipo: "Auto", titulo: "Auto admite recurso de apelación", resumen: "Registrado en SAMAI.", fecha: "2026-12-07T12:20:00-05:00", fuente: "SAMAI", url: URL_SAMAI, leida: true },
  { id: "n15", procesoId: "p8", tipo: "Auto", titulo: "Auto libra mandamiento de pago", resumen: "Registrado en la CPNU.", fecha: "2026-12-04T10:05:00-05:00", fuente: "CPNU", url: URL_CPNU, leida: true },
  { id: "n16", procesoId: "p12", tipo: "Actuación", titulo: "Actuación registrada", resumen: "Proceso con reserva. Consulta el detalle directamente en el despacho.", fecha: "2026-12-03T11:00:00-05:00", fuente: "Correo inscrito", url: URL_CPNU, leida: true },
];

export const SOLICITUDES: Solicitud[] = [
  { id: "s1", procesoId: "p1", asunto: "Solicitud de copias del expediente", etapa: 2, historial: ["2026-12-03T09:20:00-05:00", "2026-12-03T14:02:00-05:00", "2026-12-11T09:12:00-05:00"], canal: "Ventanilla virtual SAMAI" },
  { id: "s2", procesoId: "p4", asunto: "Alegatos de conclusión", etapa: 3, historial: ["2026-11-20T16:45:00-05:00", "2026-11-21T08:10:00-05:00", "2026-11-25T10:00:00-05:00", "2026-12-02T15:30:00-05:00"], canal: "Ventanilla virtual SAMAI" },
  { id: "s3", procesoId: "p2", asunto: "Memorial que aporta dictamen pericial", etapa: 1, historial: ["2026-12-10T11:00:00-05:00", "2026-12-10T15:22:00-05:00"], canal: "Ventanilla virtual SAMAI" },
  { id: "s4", procesoId: "p6", asunto: "Liquidación del crédito", etapa: 4, historial: ["2026-11-28T10:30:00-05:00", "2026-11-28T16:00:00-05:00", "2026-12-01T09:00:00-05:00", "2026-12-04T11:00:00-05:00", "2026-12-09T14:40:00-05:00"], canal: "Correo del despacho" },
  { id: "s5", procesoId: "p13", asunto: "Poder y reconocimiento de personería", etapa: 0, historial: ["2026-12-11T17:50:00-05:00"], canal: "Ventanilla virtual SAMAI" },
  { id: "s6", procesoId: "p10", asunto: "Recurso de reposición contra auto del 2 de diciembre", etapa: 2, historial: ["2026-12-04T08:30:00-05:00", "2026-12-04T12:10:00-05:00", "2026-12-09T10:20:00-05:00"], canal: "Ventanilla virtual SAMAI" },
  { id: "s7", procesoId: "p19", asunto: "Solicitud de aplazamiento de audiencia", etapa: 1, historial: ["2026-12-09T09:00:00-05:00", "2026-12-09T13:35:00-05:00"], canal: "Correo del despacho" },
];

export const AUDIENCIAS: Audiencia[] = [
  { id: "a1", procesoId: "p3", tipo: "Audiencia inicial (art. 180 CPACA)", fecha: "2026-12-15T10:00:00-05:00", modalidad: "Virtual", lugar: "Portal de audiencias SAMAI", fuente: "SAMAI" },
  { id: "a2", procesoId: "p2", tipo: "Audiencia de pruebas (art. 181 CPACA)", fecha: "2026-12-16T08:30:00-05:00", modalidad: "Presencial", lugar: "Sala 3, Edificio José Félix de Restrepo, Medellín", fuente: "SAMAI" },
  { id: "a3", procesoId: "p16", tipo: "Audiencia de conciliación (art. 77 CPTSS)", fecha: "2026-12-18T09:00:00-05:00", modalidad: "Virtual", lugar: "Enlace recibido en el correo inscrito", fuente: "Correo inscrito" },
  { id: "a4", procesoId: "p19", tipo: "Audiencia de trámite y juzgamiento", fecha: "2027-01-13T09:00:00-05:00", modalidad: "Virtual", lugar: "Enlace recibido en el correo inscrito", fuente: "Correo inscrito" },
  { id: "a5", procesoId: "p5", tipo: "Audiencia inicial (art. 372 CGP)", fecha: "2027-01-20T14:00:00-05:00", modalidad: "Virtual", lugar: "Enlace pendiente del despacho", fuente: "CPNU" },
];

// ---------- utilidades ----------

export const procesoPorId = (id: string) => PROCESOS.find((p) => p.id === id)!;

/** Canal para pedir un nuevo acceso: en SAMAI y SIUGJ se pide en su página; en lo demás, por correo al despacho. */
export const canalAcceso = (p: Proceso) => p.canalAcceso ?? (p.fuente === "SAMAI" ? "samai" : "correo");

/** Las etapas de un memorial solo se conocen en los procesos de SAMAI. */
export const tieneEtapas = (s: Solicitud) => procesoPorId(s.procesoId).fuente === "SAMAI";

export function formatoRadicado(r: string) {
  // 11001-33-36-035-2024-00123-00
  return `${r.slice(0, 5)}-${r.slice(5, 7)}-${r.slice(7, 9)}-${r.slice(9, 12)}-${r.slice(12, 16)}-${r.slice(16, 21)}-${r.slice(21, 23)}`;
}

const TZ = "America/Bogota";

export function fechaCorta(iso: string) {
  const d = new Date(iso);
  const mismoDia = d.toLocaleDateString("es-CO", { timeZone: TZ }) === AHORA.toLocaleDateString("es-CO", { timeZone: TZ });
  if (mismoDia) return d.toLocaleTimeString("es-CO", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const ayer = new Date(AHORA.getTime() - 86400000);
  if (d.toLocaleDateString("es-CO", { timeZone: TZ }) === ayer.toLocaleDateString("es-CO", { timeZone: TZ })) return "Ayer";
  return d.toLocaleDateString("es-CO", { timeZone: TZ, day: "numeric", month: "short" });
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
  return Math.round((diaLocal(new Date(iso)) - diaLocal(AHORA)) / 86400000);
}

export function diaMes(iso: string) {
  return new Date(iso).toLocaleDateString("es-CO", { timeZone: TZ, day: "numeric", month: "short" });
}

export function textoAcceso(p: Proceso) {
  const { estado, vence } = p.acceso;
  if (estado === "sin_acceso") return "Sin acceso";
  if (estado === "sin_vencimiento" || !vence) return "Sin fecha de vencimiento";
  const d = diasHasta(vence);
  if (estado === "vencido") return `Venció el ${diaMes(vence)}`;
  if (estado === "por_vencer") return d <= 1 ? "Vence mañana" : `Vence en ${d} días`;
  return `Vigente hasta el ${diaMes(vence)}`;
}

export const ORDEN_ACCESO: Record<EstadoAcceso, number> = { vencido: 0, por_vencer: 1, sin_acceso: 2, vigente: 3, sin_vencimiento: 4 };

// ---------- Seguimiento automatizado: cobertura por proceso y por fuente ----------

export type Medio = "cpnu" | "samai" | "pub" | "sgde" | "od" | "tyba" | "j21";
export type EstadoMedio = "ok" | "fallo" | "pend" | "tuyo" | "falta" | "na";

export const MEDIOS: { id: Medio; nombre: string; corto: string; como: string }[] = [
  { id: "cpnu", nombre: "CPNU", corto: "CPNU", como: "API v2 de la Rama Judicial" },
  { id: "samai", nombre: "SAMAI", corto: "SAMAI", como: "API del Consejo de Estado (simulada)" },
  { id: "pub", nombre: "Publicaciones Procesales", corto: "Publicaciones", como: "Consulta web programada por despacho" },
  { id: "sgde", nombre: "Expediente SGDE", corto: "SGDE", como: "Enlace compartido a tu correo" },
  { id: "od", nombre: "OneDrive del juzgado", corto: "OneDrive", como: "Carpeta compartida por el despacho" },
  { id: "tyba", nombre: "TYBA", corto: "TYBA", como: "Solo contigo presente (verificación anti robot)" },
  { id: "j21", nombre: "Justicia XXI", corto: "Justicia XXI", como: "Solo contigo presente (verificación anti robot)" },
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
  /** Filas de control y de detalle que dejó la consulta. */
  filas?: string;
  nota?: string;
}

const RESUMEN_CPNU = (nuevas: number, docs: number) =>
  nuevas ? `R + IDS · ${nuevas} actuación nueva (A) · ${docs} documento${docs === 1 ? "" : "s"} (DOC)` : "R + IDS · sin actuaciones nuevas en la página 1";

function coberturaBase(p: Proceso): Record<Medio, ResultadoMedio> {
  const novedadesHoy = NOVEDADES.filter((n) => n.procesoId === p.id && !n.leida);
  const deCpnu = novedadesHoy.filter((n) => n.fuente === "CPNU" || n.tambienEn?.includes("CPNU"));
  const esCA = p.jurisdiccion === "Contencioso administrativo";
  // No entramos al SGDE: solo organizamos el enlace que llega al correo. No cuenta como revisado.
  const sgde: ResultadoMedio = {
    estado: "na",
    nota:
      p.acceso.estado === "sin_acceso"
        ? "No hay un expediente compartido a tu correo."
        : "Solo organizamos el enlace del correo; no entramos al expediente.",
  };
  return {
    cpnu: { estado: "ok", filas: RESUMEN_CPNU(deCpnu.length, deCpnu.filter((n) => n.documento?.estado === "guardado").length) },
    samai: esCA ? { estado: "ok", filas: "Proceso y actuaciones consultados" } : { estado: "na" },
    pub: { estado: "ok", filas: "D · despacho revisado desde la última revisión buena" },
    sgde,
    od: { estado: "na" },
    tyba: { estado: "na" },
    j21: { estado: "na" },
  };
}

const AJUSTES: Record<string, Partial<Record<Medio, ResultadoMedio>>> = {
  p7: { pub: { estado: "fallo", filas: "ERR", nota: "Publicaciones respondió HTTP 503 tres veces. Entra al reintento del lunes 10:45 a. m." } },
  p11: {
    cpnu: { estado: "ok", filas: "NO · el despacho no registra actuaciones en la CPNU" },
    pub: { estado: "ok", filas: "D + P · 1 publicación menciona el proceso (Estado No. 087)" },
  },
  p12: {
    cpnu: { estado: "na", filas: "esPrivado = true", nota: "Proceso con reserva: la CPNU no lo publica." },
    pub: { estado: "na", nota: "Proceso con reserva." },
  },
  p17: {
    cpnu: { estado: "fallo", filas: "ERR", nota: "La CPNU respondió HTTP 429 tres veces. Se reintenta en la próxima corrida." },
    samai: { estado: "fallo", filas: "ERR", nota: "Sin respuesta tras tres intentos. Se reintenta en la próxima corrida." },
    pub: { estado: "fallo", filas: "D anunció 3 filas P, llegaron 1", nota: "Faltaron filas de detalle: el medio queda en fallo y entra al reintento." },
  },
  p18: { pub: { estado: "ok", filas: "D + P · fijación en lista del 8 de diciembre" } },
};

export const COBERTURA: Record<string, Record<Medio, ResultadoMedio>> = Object.fromEntries(
  PROCESOS.map((p) => [p.id, { ...coberturaBase(p), ...(AJUSTES[p.id] ?? {}) }])
);

// El SGDE no cuenta: no entramos al expediente. OneDrive, TYBA y Justicia XXI no aplican.
const MEDIOS_PRINCIPALES: Medio[] = ["cpnu", "samai", "pub"];

/** Un proceso queda cubierto si al menos una fuente principal lo revisó hoy con datos. */
export function cubierto(procesoId: string) {
  const c = COBERTURA[procesoId];
  if (!c) return false;
  return MEDIOS_PRINCIPALES.some((m) => c[m].estado === "ok" && !c[m].filas?.startsWith("NO"));
}

/** Instancias consultadas: el radicado base con terminación 00 a 06. */
export function instancias(p: Proceso) {
  const base = p.radicado.slice(0, 21);
  return ["00", "01", "02", "03", "04", "05", "06"].map((t) => ({
    radicado: base + t,
    terminacion: t,
    encontrado: t === p.radicado.slice(21) || (p.id === "p20" && t === "01"),
  }));
}

export interface Corrida {
  id: string;
  inicio: string;
  modo: "Completa" | "Reintento" | "Tarde" | "Manual" | "Ingreso";
  duracion: string;
  revisados: number;
  total: number;
  fallos: number;
  quien: string;
}

export const CORRIDAS: Corrida[] = [
  { id: "c6", inicio: "2026-12-12T07:50:00-05:00", modo: "Manual", duracion: "6 min 41 s", revisados: 18, total: 20, fallos: 2, quien: "Laura Restrepo" },
  { id: "c5", inicio: "2026-12-11T13:45:00-05:00", modo: "Tarde", duracion: "1 min 12 s", revisados: 20, total: 20, fallos: 0, quien: "Programada" },
  { id: "c4", inicio: "2026-12-11T10:45:00-05:00", modo: "Reintento", duracion: "2 min 03 s", revisados: 19, total: 20, fallos: 1, quien: "Programada" },
  { id: "c3", inicio: "2026-12-11T08:30:00-05:00", modo: "Completa", duracion: "7 min 18 s", revisados: 17, total: 20, fallos: 3, quien: "Programada" },
  { id: "c2", inicio: "2026-12-10T13:45:00-05:00", modo: "Tarde", duracion: "58 s", revisados: 20, total: 20, fallos: 0, quien: "Programada" },
  { id: "c1", inicio: "2026-12-10T08:30:00-05:00", modo: "Completa", duracion: "6 min 55 s", revisados: 20, total: 20, fallos: 0, quien: "Programada" },
];

export const PROXIMA_CORRIDA = "2026-12-14T08:30:00-05:00";

export const HORARIO = [
  { hora: "8:30 a. m.", modo: "Corrida completa" },
  { hora: "10:45 a. m.", modo: "Reintento de lo que falló" },
  { hora: "1:45 p. m.", modo: "Pasada de la tarde" },
];
