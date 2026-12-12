import type { Proceso } from "./data";

/**
 * Ubicación judicial de un proceso, derivada solo del radicado (metadato público):
 * los 5 primeros dígitos son el código DANE (2 del departamento + 3 del municipio)
 * y los dos siguientes la entidad (03 Consejo de Estado, 23 tribunal administrativo, 22 tribunal superior).
 * Circuito y distrito salen de la división judicial publicada por el Consejo Superior de la Judicatura.
 */
export type Ubicacion = { departamento: string; municipio: string; circuito: string; distrito: string };
export type CampoUbicacion = keyof Ubicacion;

export const CAMPOS_UBICACION: Record<CampoUbicacion, string> = {
  departamento: "Departamento",
  municipio: "Municipio / Sede",
  circuito: "Circuito judicial",
  distrito: "Distrito judicial",
};

const DEPARTAMENTO: Record<string, string> = {
  "05": "Antioquia",
  "08": "Atlántico",
  "11": "Bogotá D.C.",
  "13": "Bolívar",
  "15": "Boyacá",
  "17": "Caldas",
  "18": "Caquetá",
  "19": "Cauca",
  "20": "Cesar",
  "23": "Córdoba",
  "25": "Cundinamarca",
  "27": "Chocó",
  "41": "Huila",
  "44": "La Guajira",
  "47": "Magdalena",
  "50": "Meta",
  "52": "Nariño",
  "54": "Norte de Santander",
  "63": "Quindío",
  "66": "Risaralda",
  "68": "Santander",
  "70": "Sucre",
  "73": "Tolima",
  "76": "Valle del Cauca",
  "81": "Arauca",
  "85": "Casanare",
  "86": "Putumayo",
  "88": "San Andrés y Providencia",
  "91": "Amazonas",
  "94": "Guainía",
  "95": "Guaviare",
  "97": "Vaupés",
  "99": "Vichada",
};

/** Municipio sede → circuito y distrito judicial (jurisdicción ordinaria). */
const MUNICIPIO: Record<string, { nombre: string; circuito: string; distrito: string }> = {
  "05001": { nombre: "Medellín", circuito: "Medellín", distrito: "Medellín" },
  "08001": { nombre: "Barranquilla", circuito: "Barranquilla", distrito: "Barranquilla" },
  "11001": { nombre: "Bogotá", circuito: "Bogotá", distrito: "Bogotá" },
  "13001": { nombre: "Cartagena", circuito: "Cartagena", distrito: "Cartagena" },
  "17001": { nombre: "Manizales", circuito: "Manizales", distrito: "Manizales" },
  "25320": { nombre: "Guaduas", circuito: "Guaduas", distrito: "Cundinamarca" },
  "63001": { nombre: "Armenia", circuito: "Armenia", distrito: "Armenia" },
  "66001": { nombre: "Pereira", circuito: "Pereira", distrito: "Pereira" },
  "68001": { nombre: "Bucaramanga", circuito: "Bucaramanga", distrito: "Bucaramanga" },
  "76001": { nombre: "Cali", circuito: "Cali", distrito: "Cali" },
};

/** En lo contencioso administrativo el distrito es el del tribunal del departamento (Bogotá → Cundinamarca). */
const DISTRITO_ADMINISTRATIVO: Record<string, string> = {
  "05": "Antioquia",
  "11": "Cundinamarca",
  "13": "Bolívar",
  "17": "Caldas",
  "25": "Cundinamarca",
  "63": "Quindío",
};

export function ubicacion(p: Proceso): Ubicacion {
  const dane = p.radicado.slice(0, 5);
  const dep = dane.slice(0, 2);
  const entidad = p.radicado.slice(5, 7);
  const departamento = DEPARTAMENTO[dep] ?? "Sin identificar";
  const m = MUNICIPIO[dane];
  const municipio = m?.nombre || p.ciudad || "Sin identificar";

  if (entidad === "03") return { departamento, municipio, circuito: "No aplica (corporación)", distrito: "Nacional · Consejo de Estado" };
  const tribunal = entidad === "22" || entidad === "23" || dane.endsWith("000");
  const administrativo = p.jurisdiccion === "Contencioso administrativo";
  const distrito = administrativo ? `${DISTRITO_ADMINISTRATIVO[dep] ?? departamento} (administrativo)` : (m?.distrito ?? departamento);
  return {
    departamento,
    municipio,
    circuito: tribunal ? "No aplica (corporación)" : (m?.circuito ?? municipio),
    distrito,
  };
}
