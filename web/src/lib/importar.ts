// Importar procesos desde un archivo (CSV, TSV o Excel guardado como CSV) o desde texto pegado.
// Idea tomada de VIGILO (MIT): el archivo se lee en memoria, en el navegador, y solo se conserva el radicado.
// De cada fila no sale nada más: ni otras columnas (pueden traer nombres de partes) ni el texto de la celda.
// Sin dependencias, para poder probarlo aparte (importar.test.ts).

export const MAX_RADICADOS = 500;
/** Un CSV de 500 radicados pesa unos 15 KB: 2 MB sobra incluso con otras columnas. */
export const MAX_BYTES = 2 * 1024 * 1024;

/** Radicado de ejemplo de la plantilla: ficticio. Si llega en un archivo, se avisa en vez de agregarlo. */
export const EJEMPLO_PLANTILLA = "00000-00-00-000-0000-00000-00";

/** Plantilla descargable. Con BOM para que Excel la abra en UTF-8; con guiones para que no convierta el radicado en número. */
export const PLANTILLA_CSV = `﻿radicado\r\n${EJEMPLO_PLANTILLA}\r\n`;

export interface LecturaRadicados {
  /** Radicados válidos y únicos (23 dígitos, sin separadores), con la fila donde aparecieron primero. */
  radicados: { radicado: string; fila: number }[];
  /** Filas que repiten un radicado ya leído en el mismo archivo. */
  repetidos: { fila: number; radicado: string }[];
  /** Filas con contenido pero sin radicado válido. El motivo nunca repite el texto de la celda. */
  invalidos: { fila: number; motivo: string }[];
  /** Si se encontró la columna "radicado" en el encabezado. */
  conEncabezado: boolean;
  /** Se pasó de MAX_RADICADOS: lo demás no se leyó. */
  truncado: boolean;
}

const NUMERO_EXCEL = "Excel lo guardó como número y perdió dígitos: escribe el radicado con guiones o como texto.";
const ES_EJEMPLO = "Es el ejemplo de la plantilla: bórralo y pon tus radicados.";

/** Minúsculas y sin tildes, para comparar encabezados. */
const plano = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Separadores que se toleran dentro de un radicado: espacios, guiones (también los tipográficos), puntos, comillas, apóstrofo y el "=" de Excel. */
const SEPARADORES = /[\s ‐-―\-._'"=]/g;
// Un radicado dentro de un texto más largo, con o sin separadores entre los grupos.
const SEP = "[\\s\\u00A0\\u2010-\\u2015\\-.]?";
const RE_RADICADO = new RegExp(`(?:^|\\D)(\\d{5}${SEP}\\d{2}${SEP}\\d{2}${SEP}\\d{3}${SEP}\\d{4}${SEP}\\d{5}${SEP}\\d{2})(?=\\D|$)`, "g");
const RE_NUMERO_EXCEL = /^\d+([.,]\d+)?e\+?\d+$/i;

/** Radicados de una celda: la celda entera si solo trae dígitos y separadores; si no, los que aparezcan dentro del texto. */
export function radicadosDeCelda(celda: string): string[] {
  const limpia = celda.replace(SEPARADORES, "");
  if (/^\d{23}$/.test(limpia)) return [limpia];
  return [...celda.matchAll(RE_RADICADO)].map((m) => m[1].replace(/\D/g, ""));
}

/** Por qué una celda no sirve. No incluye el contenido de la celda. */
function motivo(celdas: string[]): string {
  for (const c of celdas) if (RE_NUMERO_EXCEL.test(c.trim().replace(/^["']+|["']+$/g, ""))) return NUMERO_EXCEL;
  for (const c of celdas) {
    const limpia = c.replace(SEPARADORES, "");
    if (/^\d+$/.test(limpia)) {
      if (limpia.length === 22) return "Tiene 22 dígitos: Excel pudo quitarle el 0 inicial (escríbelo con guiones o como texto).";
      return `Tiene ${limpia.length} ${limpia.length === 1 ? "dígito" : "dígitos"}; el radicado tiene 23.`;
    }
  }
  return "No tiene un radicado de 23 dígitos.";
}

/** El separador de columnas más frecuente en la primera línea con contenido (fuera de comillas). */
function separador(texto: string): string {
  const linea = texto.split("\n").find((l) => l.trim()) ?? "";
  let mejor = ",";
  let max = 0;
  for (const s of [";", "\t", ",", "|"]) {
    let n = 0;
    let comillas = false;
    for (const ch of linea) {
      if (ch === '"') comillas = !comillas;
      else if (ch === s && !comillas) n++;
    }
    if (n > max) [mejor, max] = [s, n];
  }
  return mejor;
}

/** CSV según RFC 4180: comillas dobles, "" dentro de comillas y saltos de línea dentro de una celda. */
export function filasCsv(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const sep = separador(t);
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (ch === '"') comillas = false;
      else celda += ch;
    } else if (ch === '"' && !celda.trim()) {
      comillas = true;
      celda = "";
    } else if (ch === sep) {
      fila.push(celda);
      celda = "";
    } else if (ch === "\n") {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
    } else celda += ch;
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

const vacia = (fila: string[]) => fila.every((c) => !c.trim());
const esEncabezadoRadicado = (c: string) => /radicad|radicacion/.test(plano(c));

/**
 * Lee un CSV, TSV o texto pegado y devuelve solo los radicados.
 * Con una columna "radicado" (o "número de radicación") en el encabezado, lee solo esa columna;
 * sin ella, toma de cada fila cualquier celda con 23 dígitos. `fila` es el número que se ve en Excel.
 */
export function leerRadicados(texto: string): LecturaRadicados {
  const filas = filasCsv(texto);
  const r: LecturaRadicados = { radicados: [], repetidos: [], invalidos: [], conEncabezado: false, truncado: false };
  const primera = filas.findIndex((f) => !vacia(f));
  if (primera < 0) return r;

  let columna = filas[primera].findIndex(esEncabezadoRadicado);
  let desde = primera;
  if (columna >= 0) {
    r.conEncabezado = true;
    desde = primera + 1;
  } else if (filas[primera].every((c) => !/\d/.test(c))) {
    desde = primera + 1; // Encabezado sin columna "radicado" (p. ej. "Proceso;Cliente"): se buscan en cualquier celda.
    columna = -1;
  }

  const ejemplo = EJEMPLO_PLANTILLA.replace(/\D/g, "");
  const vistos = new Map<string, number>();
  for (let i = desde; i < filas.length; i++) {
    const celdas = columna >= 0 ? [filas[i][columna] ?? ""] : filas[i];
    if (vacia(filas[i])) continue;
    const fila = i + 1;
    if (columna >= 0 && vacia(celdas)) {
      r.invalidos.push({ fila, motivo: "Falta el radicado." });
      continue;
    }
    const encontrados = [...new Set(celdas.flatMap(radicadosDeCelda))];
    if (!encontrados.length) {
      r.invalidos.push({ fila, motivo: motivo(celdas) });
      continue;
    }
    for (const radicado of encontrados) {
      if (radicado === ejemplo) {
        r.invalidos.push({ fila, motivo: ES_EJEMPLO });
      } else if (vistos.has(radicado)) {
        r.repetidos.push({ fila, radicado });
      } else if (r.radicados.length >= MAX_RADICADOS) {
        r.truncado = true;
        return r;
      } else {
        vistos.set(radicado, fila);
        r.radicados.push({ radicado, fila });
      }
    }
  }
  return r;
}

/** Un .xlsx o .xls no se puede leer sin librería: se reconoce por la firma del archivo y se pide guardarlo como CSV. */
export function esExcelBinario(nombre: string, inicio: Uint8Array): boolean {
  const zip = inicio[0] === 0x50 && inicio[1] === 0x4b; // "PK": .xlsx
  const ole = inicio[0] === 0xd0 && inicio[1] === 0xcf; // .xls antiguo
  return zip || ole || /\.(xlsx|xlsm|xls|ods|numbers)$/i.test(nombre);
}

/** Descarga la plantilla, generada aquí mismo: no hace falta pedirla al servidor. */
export function descargarPlantilla() {
  const url = URL.createObjectURL(new Blob([PLANTILLA_CSV], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "plantilla-radicados-litigo.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
