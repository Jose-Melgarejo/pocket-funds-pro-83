/// <reference types="node" />
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isHiddenAutoRetiro,
  kindForTab,
  moverKinds,
  rankCategoriesByUse,
  tabForKind,
} from "./form-logic.ts";

test("Gasto usa el tipo correcto según la entidad", () => {
  assert.equal(kindForTab("gasto", "personal"), "gasto_personal");
  assert.equal(kindForTab("gasto", "business"), "gasto_negocio");
  assert.equal(kindForTab("ingreso", "business"), "ingreso_personal");
});

test("Mover plata respeta el subtipo si vale para la entidad", () => {
  assert.equal(kindForTab("mover", "personal", "pago_tarjeta"), "pago_tarjeta");
  // Pago de tarjeta no existe en un negocio: cae en el primero disponible
  assert.equal(kindForTab("mover", "business", "pago_tarjeta"), "retiro_negocio");
  assert.equal(kindForTab("mover", "business", "transferencia"), "transferencia");
  assert.equal(kindForTab("mover", "personal", null), moverKinds("personal")[0]);
});

test("Cada tipo existente abre en su pestaña", () => {
  assert.equal(tabForKind("gasto_personal"), "gasto");
  assert.equal(tabForKind("gasto_negocio"), "gasto");
  assert.equal(tabForKind(null), "gasto");
  assert.equal(tabForKind("ingreso_personal"), "ingreso");
  for (const k of [
    "retiro_negocio",
    "transferencia",
    "pago_tarjeta",
    "ahorro_inversion",
  ] as const) {
    assert.equal(tabForKind(k), "mover");
  }
});

test("Ida y vuelta: pestaña + subtipo reconstruyen el mismo tipo", () => {
  for (const type of ["personal", "business"] as const) {
    const kinds = [kindForTab("gasto", type), "ingreso_personal" as const, ...moverKinds(type)];
    for (const k of kinds) assert.equal(kindForTab(tabForKind(k), type, k), k);
  }
});

test("Categorías más usadas primero, empates en el orden original", () => {
  const ids = ["a", "b", "c", "d"];
  assert.deepEqual(rankCategoriesByUse(ids, ["c", "c", "b", null, "c", "b", "x"]), [
    "c",
    "b",
    "a",
    "d",
  ]);
  assert.deepEqual(rankCategoriesByUse(ids, []), ids);
});

test("El retiro automático se oculta solo en la entidad que lo recibe", () => {
  const retiro = { group_id: "g1", kind: "retiro_negocio", to_entity_id: "personal" };
  assert.equal(isHiddenAutoRetiro(retiro, "personal"), true);
  assert.equal(isHiddenAutoRetiro(retiro, "negocio"), false);
  assert.equal(isHiddenAutoRetiro({ ...retiro, group_id: null }, "personal"), false);
  assert.equal(
    isHiddenAutoRetiro({ group_id: "g1", kind: "gasto_personal", to_entity_id: null }, "personal"),
    false,
  );
});
