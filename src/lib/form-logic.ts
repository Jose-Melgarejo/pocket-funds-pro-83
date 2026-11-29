// Lógica pura del formulario de carga (sin React ni Supabase) para poder testearla.

import type { MovementKind } from "./finance-logic";

export type EntityType = "personal" | "business";

/** Las tres pestañas del formulario. */
export type FormTab = "gasto" | "ingreso" | "mover";

/** Tipos que van dentro de "Mover plata", según la entidad en la que se carga. */
export function moverKinds(entityType: EntityType): MovementKind[] {
  return entityType === "business"
    ? ["retiro_negocio", "transferencia"]
    : ["retiro_negocio", "pago_tarjeta", "ahorro_inversion"];
}

/** En qué pestaña cae un tipo de movimiento (para abrir uno existente). */
export function tabForKind(kind: MovementKind | null | undefined): FormTab {
  if (kind === "ingreso_personal") return "ingreso";
  if (!kind || kind === "gasto_personal" || kind === "gasto_negocio") return "gasto";
  return "mover";
}

/**
 * Tipo de movimiento final según la pestaña y la entidad.
 * En "mover" se usa el subtipo elegido; si no vale para la entidad, el primero disponible.
 */
export function kindForTab(
  tab: FormTab,
  entityType: EntityType,
  moverKind?: MovementKind | null,
): MovementKind {
  if (tab === "ingreso") return "ingreso_personal";
  if (tab === "gasto") return entityType === "business" ? "gasto_negocio" : "gasto_personal";
  const options = moverKinds(entityType);
  return moverKind && options.includes(moverKind) ? moverKind : options[0];
}

/**
 * Ordena las categorías por uso (más usadas primero) y, a igual uso, por el orden original.
 * Devuelve los ids.
 */
export function rankCategoriesByUse(
  categoryIds: string[],
  usedCategoryIds: (string | null | undefined)[],
): string[] {
  const counts = new Map<string, number>();
  for (const id of usedCategoryIds) {
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return categoryIds
    .map((id, i) => ({ id, i, n: counts.get(id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.id);
}

/** Cuántas categorías se muestran como botones antes de "Ver todas". */
export const TOP_CATEGORIES = 6;

/**
 * El retiro automático de un gasto pagado con la billetera de un negocio no se lista
 * en la entidad que lo recibe (Personal): ahí ya se ve el gasto. Sigue sumando en los totales.
 */
export function isHiddenAutoRetiro(
  m: { group_id?: string | null; kind: MovementKind | string | null; to_entity_id: string | null },
  entityId: string,
): boolean {
  return !!m.group_id && m.kind === "retiro_negocio" && m.to_entity_id === entityId;
}
