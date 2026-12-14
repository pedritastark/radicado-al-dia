// Pruebas del lector de radicados. Sin dependencias nuevas: node:test con tsx (el del backend).
// Correr desde la raíz del repo:  backend/node_modules/.bin/tsx --test web/src/lib/importar.test.ts
// Los radicados son ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EJEMPLO_PLANTILLA, filasCsv, leerRadicados, MAX_RADICADOS, PLANTILLA_CSV, radicadosDeCelda } from "./importar";

const A = "11001310300120990000100";
const B = "05001400300219990000200";
const C = "25000233600020990000300";
const radicados = (t: string) => leerRadicados(t).radicados.map((r) => r.radicado);

test("una columna con encabezado y BOM", () => {
  const r = leerRadicados(`﻿radicado\r\n${A}\r\n${B}\r\n`);
  assert.equal(r.conEncabezado, true);
  assert.deepEqual(r.radicados, [
    { radicado: A, fila: 2 },
    { radicado: B, fila: 3 },
  ]);
  assert.deepEqual(r.invalidos, []);
});

test("punto y coma (Excel en español) y la columna radicado no es la primera", () => {
  const r = leerRadicados(`Cliente;Número de radicación;Notas\nFulano;${A};x\nMengano;${B};y`);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A, B]);
  // Solo sale el radicado: ni el cliente ni las notas.
  assert.equal(JSON.stringify(r).includes("Fulano"), false);
});

test("tabulador (TSV o copiado desde Excel)", () => {
  assert.deepEqual(radicados(`proceso\tradicado\n1\t${A}\n2\t${B}`), [A, B]);
});

test("comillas, comillas dobladas y saltos de línea dentro de una celda", () => {
  const csv = `"nota","radicado"\n"dice ""hola""\ny sigue","${A}"\n"otra, con coma","${B}"`;
  assert.deepEqual(filasCsv(csv)[1], ['dice "hola"\ny sigue', A]);
  const r = leerRadicados(csv);
  assert.deepEqual(radicados(csv), [A, B]);
  // La fila es el registro (como en Excel), no la línea física.
  assert.equal(r.radicados[1].fila, 3);
});

test("filas vacías y filas con solo separadores se saltan sin contar como inválidas", () => {
  const r = leerRadicados(`radicado;otra\n\n${A};\n;;\n   \n${B};`);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A, B]);
  assert.deepEqual(r.invalidos, []);
  assert.equal(r.radicados[1].fila, 6);
});

test("radicado con guiones, espacios, puntos, guion largo, apóstrofo y =\"...\" de Excel", () => {
  for (const celda of [
    "11001-31-03-001-2099-00001-00",
    " 11001 31 03 001 2099 00001 00 ",
    "11001.31.03.001.2099.00001.00",
    "11001–31–03–001–2099–00001–00",
    "'11001310300120990000100",
    '="11001310300120990000100"',
  ])
    assert.deepEqual(radicadosDeCelda(celda), [A], celda);
});

test("radicado dentro de un texto pegado", () => {
  assert.deepEqual(radicadosDeCelda(`Rad. ${A} (juzgado 1) y 05001-40-03-002-1999-00002-00.`), [A, B]);
  assert.deepEqual(radicadosDeCelda("12345678901234567890123456"), []); // 26 dígitos: no es un radicado
});

test("repetidos en el archivo, también escritos distinto", () => {
  const r = leerRadicados(`${A}\n${B}\n11001-31-03-001-2099-00001-00\n${A}`);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A, B]);
  assert.deepEqual(r.repetidos, [
    { fila: 3, radicado: A },
    { fila: 4, radicado: A },
  ]);
});

test("inválidos con su fila y un motivo que no repite la celda", () => {
  const r = leerRadicados(`radicado\n${A}\n1.10013E+22\n1100131030012099000010\n123\nJuan Pérez\n`);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A]);
  assert.deepEqual(
    r.invalidos.map((x) => x.fila),
    [3, 4, 5, 6]
  );
  assert.match(r.invalidos[0].motivo, /Excel/);
  assert.match(r.invalidos[1].motivo, /22 dígitos/);
  assert.match(r.invalidos[2].motivo, /3 dígitos/);
  assert.equal(r.invalidos.some((x) => x.motivo.includes("Juan")), false);
});

test("con encabezado, una fila con otras columnas pero sin radicado es inválida", () => {
  const r = leerRadicados(`radicado,cliente\n${A},x\n,y`);
  assert.deepEqual(r.invalidos, [{ fila: 3, motivo: "Falta el radicado." }]);
});

test("sin encabezado: varias columnas, toma cualquier celda con 23 dígitos", () => {
  const r = leerRadicados(`${A},${C}\nx,${B}`);
  assert.equal(r.conEncabezado, false);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A, C, B]);
});

test("encabezado sin columna radicado no cuenta como fila inválida", () => {
  const r = leerRadicados(`Proceso;Cliente\n${A};x`);
  assert.deepEqual(r.radicados.map((x) => x.radicado), [A]);
  assert.deepEqual(r.invalidos, []);
});

test("la plantilla sin llenar no agrega el ejemplo", () => {
  const r = leerRadicados(PLANTILLA_CSV);
  assert.equal(r.conEncabezado, true);
  assert.deepEqual(r.radicados, []);
  assert.equal(r.invalidos.length, 1);
  assert.equal(r.invalidos[0].fila, 2);
  assert.ok(EJEMPLO_PLANTILLA.replace(/\D/g, "").length === 23);
});

test("texto vacío o solo espacios", () => {
  assert.deepEqual(leerRadicados("").radicados, []);
  assert.deepEqual(leerRadicados("﻿\n \n").invalidos, []);
});

test(`tope de ${MAX_RADICADOS} radicados`, () => {
  const lineas = Array.from({ length: MAX_RADICADOS + 3 }, (_, i) => `11001310300120${String(i).padStart(9, "0")}`);
  const r = leerRadicados(lineas.join("\n"));
  assert.equal(r.radicados.length, MAX_RADICADOS);
  assert.equal(r.truncado, true);
});
