/// <reference types="node" />
import { test } from "node:test";
import assert from "node:assert/strict";
import { nombreDePeriodo, rangoDePeriodo } from "./periodo.ts";

const hoy = new Date(2026, 10, 30); // 30 de noviembre de 2026

test("Este mes, mes anterior y últimos 3 meses", () => {
  assert.deepEqual(rangoDePeriodo("mes", hoy), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(rangoDePeriodo("mes_anterior", hoy), { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual(rangoDePeriodo("3_meses", hoy), { from: "2026-09-01", to: "2026-11-30" });
});

test("En enero, el mes anterior es diciembre del año pasado", () => {
  const enero = new Date(2027, 0, 15);
  assert.deepEqual(rangoDePeriodo("mes_anterior", enero), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(rangoDePeriodo("3_meses", enero), { from: "2026-11-01", to: "2027-01-31" });
});

test("Todo y personalizado no tienen rango propio", () => {
  assert.equal(rangoDePeriodo("todo", hoy), null);
  assert.equal(rangoDePeriodo("personalizado", hoy), null);
});

test("Nombre del período para el título", () => {
  assert.equal(nombreDePeriodo("mes", hoy), "noviembre 2026");
  assert.equal(nombreDePeriodo("mes_anterior", hoy), "octubre 2026");
  assert.equal(nombreDePeriodo("3_meses", hoy), "septiembre a noviembre 2026");
  assert.equal(nombreDePeriodo("3_meses", new Date(2027, 0, 15)), "noviembre 2026 a enero 2027");
  assert.equal(nombreDePeriodo("todo", hoy), "todo el historial");
});
