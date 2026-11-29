/// <reference types="node" />
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  amountForEntity,
  computeStats,
  ingresosVisibles,
  type MovementLike,
} from "./finance-logic.ts";

const PERSONAL = "personal";
const IFIX = "ifixcell";
const TC_MG = "tc-monte-grande";

const mov = (m: Partial<MovementLike> & Pick<MovementLike, "amount">): MovementLike => ({
  type: "expense",
  kind: "gasto_personal",
  entity_id: PERSONAL,
  to_entity_id: null,
  ...m,
});

// Caso 1: sueldo/retiro de $900.000 de un negocio a Personal (un solo registro).
const retiro = mov({
  amount: 900_000,
  kind: "retiro_negocio",
  type: "expense",
  entity_id: IFIX,
  to_entity_id: PERSONAL,
});

test("retiro: sale del negocio y entra en Personal sin contarse como ingreso ni gasto", () => {
  const negocio = computeStats([retiro], IFIX);
  assert.equal(negocio.gastos, 0);
  assert.equal(negocio.ingresos, 0);
  assert.equal(negocio.transferencias_enviadas, 900_000);
  assert.equal(negocio.balance, -900_000);

  const personal = computeStats([retiro], PERSONAL);
  assert.equal(personal.ingresos, 0);
  assert.equal(personal.gastos, 0);
  assert.equal(personal.transferencias_recibidas, 900_000);
  assert.equal(personal.balance, 900_000);
});

test("retiro: no aparece en una tercera entidad", () => {
  const otro = computeStats([retiro], TC_MG);
  assert.equal(otro.balance, 0);
  assert.equal(amountForEntity(retiro, TC_MG), 0);
});

test("ingreso externo en Personal se distingue del retiro", () => {
  const externo = mov({ amount: 100_000, kind: "ingreso_personal", type: "income" });
  const s = computeStats([retiro, externo], PERSONAL);
  assert.equal(s.ingresos, 100_000);
  assert.equal(s.transferencias_recibidas, 900_000);
  assert.equal(s.balance, 1_000_000);
});

// Caso 2: gasto personal posterior impacta solo en Personal.
test("gasto personal impacta solo en Personal", () => {
  const gasto = mov({ amount: 25_000 });
  assert.equal(computeStats([retiro, gasto], PERSONAL).gastos, 25_000);
  assert.equal(computeStats([retiro, gasto], PERSONAL).balance, 875_000);
  assert.equal(computeStats([retiro, gasto], IFIX).gastos, 0);
  assert.equal(computeStats([retiro, gasto], IFIX).balance, -900_000);
});

// Caso 2b: gasto operativo impacta solo en el negocio que lo hizo.
test("gasto operativo impacta solo en su negocio", () => {
  const operativo = mov({ amount: 40_000, kind: "gasto_negocio", entity_id: IFIX });
  assert.equal(computeStats([operativo], IFIX).gastos, 40_000);
  assert.equal(computeStats([operativo], PERSONAL).gastos, 0);
  assert.equal(computeStats([operativo], TC_MG).gastos, 0);
});

// Caso 3: transferencia entre negocios.
test("transferencia entre negocios no infla ingresos ni gastos", () => {
  const t = mov({
    amount: 50_000,
    kind: "transferencia",
    entity_id: IFIX,
    to_entity_id: TC_MG,
  });
  const origen = computeStats([t], IFIX);
  const destino = computeStats([t], TC_MG);
  assert.deepEqual(
    [origen.ingresos, origen.gastos, origen.transferencias_enviadas],
    [0, 0, 50_000],
  );
  assert.deepEqual(
    [destino.ingresos, destino.gastos, destino.transferencias_recibidas],
    [0, 0, 50_000],
  );
  assert.equal(origen.balance + destino.balance, 0);
});

test("pago de tarjeta y ahorro no se suman a Gastos", () => {
  const consumo = mov({ amount: 10_000 });
  const pago = mov({ amount: 10_000, kind: "pago_tarjeta" });
  const ahorro = mov({ amount: 5_000, kind: "ahorro_inversion" });
  const s = computeStats([consumo, pago, ahorro], PERSONAL);
  assert.equal(s.gastos, 10_000);
  assert.equal(s.pagos_tarjeta, 10_000);
  assert.equal(s.ahorro_inversion, 5_000);
  // El balance sigue restando todo, igual que antes del cambio.
  assert.equal(s.balance, -25_000);
});

test("amountForEntity y computeStats dan el mismo balance", () => {
  const movs = [
    retiro,
    mov({ amount: 25_000 }),
    mov({ amount: 100_000, kind: "ingreso_personal", type: "income" }),
    mov({ amount: 10_000, kind: "pago_tarjeta" }),
  ];
  for (const e of [PERSONAL, IFIX, TC_MG]) {
    const sum = movs.reduce((acc, m) => acc + amountForEntity(m, e), 0);
    assert.equal(sum, computeStats(movs, e).balance);
  }
});

test("En Personal los retiros recibidos se muestran como ingresos; en un negocio no", () => {
  const movs = [
    mov({ type: "expense", kind: "retiro_negocio", amount: 1000, entity_id: TC_MG, to_entity_id: PERSONAL }),
    mov({ type: "expense", kind: "gasto_personal", amount: 300, entity_id: PERSONAL }),
  ];
  const p = computeStats(movs, PERSONAL);
  assert.equal(ingresosVisibles(p, "personal"), 1000);
  assert.equal(p.balance, 700); // el balance no cambia
  const b = computeStats(movs, TC_MG);
  assert.equal(ingresosVisibles(b, "business"), 0);
  assert.equal(b.gastos, 0); // el retiro no es gasto del negocio
});
