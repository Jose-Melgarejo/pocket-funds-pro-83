// Lógica financiera pura (sin Supabase ni React) para poder testearla.
// Es la única fuente de verdad para Dashboard, Movimientos y Reportes.

export type MovementType = "income" | "expense";

export type MovementKind =
  | "ingreso_personal"
  | "gasto_personal"
  | "gasto_negocio"
  | "retiro_negocio"
  | "transferencia"
  | "pago_tarjeta"
  | "ahorro_inversion";

/** Campos mínimos de un movimiento que necesita el cálculo. */
export interface MovementLike {
  type: MovementType;
  kind: MovementKind | null;
  amount: number;
  entity_id: string | null;
  to_entity_id: string | null;
}

/**
 * Cómo impacta un movimiento en una entidad:
 * - ingreso:  ingreso externo (ventas, sueldo de un tercero, etc.)
 * - gasto:    gasto real/operativo
 * - enviado:  retiro o transferencia que sale hacia otra entidad propia
 * - recibido: retiro o transferencia que llega desde otra entidad propia
 * - tarjeta:  pago de tarjeta (mueve plata entre cuentas, no es un gasto nuevo)
 * - ahorro:   ahorro o inversión (sale de la caja, pero no es un gasto)
 * - ninguno:  el movimiento no involucra a la entidad
 */
export type Bucket =
  "ingreso" | "gasto" | "enviado" | "recibido" | "tarjeta" | "ahorro" | "ninguno";

export function classifyForEntity(m: MovementLike, entityId: string): Bucket {
  const isOrigin = m.entity_id === entityId;
  const isDest = m.to_entity_id === entityId;

  if (m.to_entity_id) {
    if (isOrigin && isDest) return "ninguno"; // movimiento a sí misma: neutro
    if (isOrigin) return "enviado";
    if (isDest) return "recibido";
    return "ninguno";
  }
  if (!isOrigin) return "ninguno";
  if (m.kind === "pago_tarjeta") return "tarjeta";
  if (m.kind === "ahorro_inversion") return "ahorro";
  return m.type === "income" ? "ingreso" : "gasto";
}

/** Signo del movimiento para la entidad (positivo entra, negativo sale). */
export function amountForEntity(m: MovementLike, entityId: string): number {
  switch (classifyForEntity(m, entityId)) {
    case "ingreso":
    case "recibido":
      return m.amount;
    case "gasto":
    case "enviado":
    case "tarjeta":
    case "ahorro":
      return -m.amount;
    default:
      return 0;
  }
}

export interface EntityStats {
  /** Ingresos externos (no incluye lo recibido de otras entidades propias). */
  ingresos: number;
  /** Gastos reales/operativos (no incluye retiros, transferencias, tarjeta ni ahorro). */
  gastos: number;
  /** Retiros/transferencias enviadas a otras entidades propias. */
  transferencias_enviadas: number;
  /** Retiros/transferencias recibidas de otras entidades propias. */
  transferencias_recibidas: number;
  pagos_tarjeta: number;
  ahorro_inversion: number;
  /** Variación neta de la caja de la entidad. No cambia respecto del cálculo anterior. */
  balance: number;
}

export function computeStats(movs: MovementLike[], entityId: string): EntityStats {
  const s: EntityStats = {
    ingresos: 0,
    gastos: 0,
    transferencias_enviadas: 0,
    transferencias_recibidas: 0,
    pagos_tarjeta: 0,
    ahorro_inversion: 0,
    balance: 0,
  };
  for (const m of movs) {
    const amount = Number(m.amount) || 0;
    switch (classifyForEntity(m, entityId)) {
      case "ingreso":
        s.ingresos += amount;
        break;
      case "gasto":
        s.gastos += amount;
        break;
      case "enviado":
        s.transferencias_enviadas += amount;
        break;
      case "recibido":
        s.transferencias_recibidas += amount;
        break;
      case "tarjeta":
        s.pagos_tarjeta += amount;
        break;
      case "ahorro":
        s.ahorro_inversion += amount;
        break;
    }
  }
  s.balance =
    s.ingresos +
    s.transferencias_recibidas -
    s.gastos -
    s.transferencias_enviadas -
    s.pagos_tarjeta -
    s.ahorro_inversion;
  return s;
}

/**
 * Ingresos que se muestran en pantalla. En una entidad personal, lo que llega de los
 * negocios propios (retiros/sueldo) es el ingreso real de la persona, así que se suma.
 * En un negocio, lo recibido de otra entidad propia no es un ingreso. No cambia el balance.
 */
export function ingresosVisibles(
  s: Pick<EntityStats, "ingresos" | "transferencias_recibidas">,
  entityType: "personal" | "business" | undefined,
): number {
  return entityType === "personal" ? s.ingresos + s.transferencias_recibidas : s.ingresos;
}
