import { supabase } from "@/integrations/supabase/client";

// ─── Types ────────────────────────────────────────────────────────────────────

import type { MovementKind, MovementType } from "./finance-logic";

export type { MovementKind, MovementType, EntityStats, Bucket } from "./finance-logic";
export { amountForEntity, computeStats, classifyForEntity, ingresosVisibles } from "./finance-logic";

export function kindToType(kind: MovementKind): MovementType {
  return kind === "ingreso_personal" ? "income" : "expense";
}

export const KIND_LABELS: Record<MovementKind, string> = {
  ingreso_personal: "Ingreso",
  gasto_personal: "Gasto",
  gasto_negocio: "Gasto negocio",
  retiro_negocio: "Retiro / Sueldo",
  transferencia: "Transferencia",
  pago_tarjeta: "Pago tarjeta",
  ahorro_inversion: "Ahorro / inversión",
};

export const KIND_GROUPS_PERSONAL: { label: string; kinds: MovementKind[] }[] = [
  {
    label: "Movimientos",
    kinds: ["ingreso_personal", "gasto_personal", "pago_tarjeta", "ahorro_inversion"],
  },
  { label: "Desde negocio", kinds: ["retiro_negocio"] },
];

export const KIND_GROUPS_BUSINESS: { label: string; kinds: MovementKind[] }[] = [
  { label: "Movimientos", kinds: ["ingreso_personal", "gasto_negocio"] },
  { label: "Intercompany", kinds: ["retiro_negocio", "transferencia"] },
];

export interface Entity {
  id: string;
  name: string;
  type: "personal" | "business";
  color: string;
  active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Account {
  id: string;
  name: string;
  type: "personal" | "business";
  entity_id: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  suggested_type: "income" | "expense" | "both";
  active: boolean;
  entity_id?: string | null;
}

export interface Movement {
  id: string;
  date: string;
  description: string | null;
  type: MovementType;
  kind: MovementKind | null;
  category_id: string | null;
  account_id: string | null;
  to_account_id: string | null;
  entity_id: string | null;
  to_entity_id: string | null;
  /** Movimientos cargados juntos (gasto personal + retiro automático del negocio). */
  group_id: string | null;
  is_planned: boolean;
  amount: number;
  notes: string | null;
  created_at: string;
}

export interface MovementWithRefs extends Movement {
  category?: Category | null;
  account?: Account | null;
  entity?: Entity | null;
  to_entity?: Entity | null;
}

// ─── Formatters ───────────────────────────────────────────────────────────────

export const fmtMoney = (n: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(n || 0);

export const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", { day: "2-digit", month: "short" });
};

export function monthRange(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth();
  const toIso = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { from: toIso(new Date(y, m, 1)), to: toIso(new Date(y, m + 1, 0)) };
}

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ─── Entities ─────────────────────────────────────────────────────────────────

export async function listEntities(): Promise<Entity[]> {
  const { data, error } = await supabase
    .from("entities")
    .select("*")
    .eq("active", true)
    .order("sort_order");
  if (error) throw error;
  return data as Entity[];
}

export async function createEntity(input: {
  name: string;
  type: "personal" | "business";
  color: string;
}) {
  const { error } = await supabase.from("entities").insert(input);
  if (error) throw error;
}

export async function updateEntity(
  id: string,
  input: Partial<Pick<Entity, "name" | "type" | "color" | "active" | "sort_order">>,
) {
  const { error } = await supabase.from("entities").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteEntity(id: string) {
  const { error } = await supabase.from("entities").delete().eq("id", id);
  if (error) throw error;
}

// ─── Accounts ─────────────────────────────────────────────────────────────────

export async function listAccounts(): Promise<Account[]> {
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .eq("active", true)
    .order("name");
  if (error) throw error;
  return data as Account[];
}

export async function createAccount(input: {
  name: string;
  type: "personal" | "business";
  entity_id?: string | null;
}) {
  const { error } = await supabase.from("accounts").insert(input);
  if (error) throw error;
}

export async function updateAccount(
  id: string,
  input: Partial<Pick<Account, "name" | "type" | "entity_id" | "active">>,
) {
  const { error } = await supabase.from("accounts").update(input).eq("id", id);
  if (error) throw error;
}

// ─── Categories ───────────────────────────────────────────────────────────────

export async function listCategories(entityId?: string): Promise<Category[]> {
  let q = supabase.from("categories").select("*").eq("active", true).order("name");
  if (entityId) {
    q = q.or(`entity_id.eq.${entityId},entity_id.is.null`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return data as Category[];
}

export async function listCategoriesForEntity(entityId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("entity_id", entityId)
    .eq("active", true)
    .order("suggested_type")
    .order("name");
  if (error) throw error;
  return data as Category[];
}

export async function createCategory(input: {
  name: string;
  suggested_type: "income" | "expense" | "both";
  entity_id?: string | null;
}) {
  const { error } = await supabase.from("categories").insert(input);
  if (error) throw error;
}

export async function updateCategory(
  id: string,
  input: Partial<Pick<Category, "name" | "suggested_type" | "active">>,
) {
  const { error } = await supabase.from("categories").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteCategory(id: string) {
  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) throw error;
}

// ─── Movements ────────────────────────────────────────────────────────────────

const MOVEMENT_SELECT =
  "*, category:categories(*), account:accounts!account_id(*), entity:entities!entity_id(*), to_entity:entities!to_entity_id(*)";

export async function listMovements(filters?: {
  from?: string;
  to?: string;
  entityId?: string | "all";
  type?: MovementType | "all";
  kind?: MovementKind | "all";
  categoryId?: string | "all";
  accountId?: string | "all";
  search?: string;
}): Promise<MovementWithRefs[]> {
  let q = supabase
    .from("movements")
    .select(MOVEMENT_SELECT)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  if (filters?.from) q = q.gte("date", filters.from);
  if (filters?.to) q = q.lte("date", filters.to);
  if (filters?.entityId && filters.entityId !== "all") {
    // Show movements that belong to this entity OR are intercompany TO this entity
    q = q.or(`entity_id.eq.${filters.entityId},to_entity_id.eq.${filters.entityId}`);
  }
  if (filters?.type && filters.type !== "all") q = q.eq("type", filters.type);
  if (filters?.kind && filters.kind !== "all") q = q.eq("kind", filters.kind);
  if (filters?.categoryId && filters.categoryId !== "all")
    q = q.eq("category_id", filters.categoryId);
  if (filters?.accountId && filters.accountId !== "all") q = q.eq("account_id", filters.accountId);
  if (filters?.search) q = q.ilike("description", `%${filters.search}%`);

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as MovementWithRefs[];
}

export async function createMovement(input: {
  date: string;
  description?: string | null;
  type: MovementType;
  kind?: MovementKind | null;
  category_id: string;
  account_id?: string | null;
  entity_id?: string | null;
  to_entity_id?: string | null;
  is_planned?: boolean;
  amount: number;
  notes?: string | null;
}) {
  const { error } = await supabase.from("movements").insert(input);
  if (error) throw error;
}

export async function updateMovement(
  id: string,
  input: Partial<Omit<Movement, "id" | "created_at">>,
) {
  const { error } = await supabase.from("movements").update(input).eq("id", id);
  if (error) throw error;
}

/** Borra un movimiento. Si está atado a otro (gasto + retiro automático), borra los dos. */
export async function deleteMovement(id: string, groupId?: string | null) {
  const q = supabase.from("movements").delete();
  const { error } = groupId ? await q.eq("group_id", groupId) : await q.eq("id", id);
  if (error) throw error;
}

/**
 * Guarda un gasto personal pagado (o que estaba pagado) con la billetera de un negocio.
 * La base crea/actualiza en una sola operación el gasto y el retiro del negocio a Personal.
 * Si la billetera ya no es de un negocio, borra el retiro y desata el gasto.
 */
export async function saveGastoPersonal(input: {
  id?: string | null;
  personalEntityId: string;
  date: string;
  amount: number;
  categoryId: string;
  accountId: string | null;
  description: string | null;
  notes: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc("guardar_gasto_personal", {
    p_id: input.id ?? null,
    p_personal_entity_id: input.personalEntityId,
    p_date: input.date,
    p_amount: input.amount,
    p_category_id: input.categoryId,
    p_account_id: input.accountId,
    p_description: input.description,
    p_notes: input.notes,
  });
  if (error) throw error;
  return data as string;
}

/** El gasto personal de un grupo (para editar el par desde el retiro automático). */
export async function getGroupExpense(groupId: string): Promise<MovementWithRefs | null> {
  const { data, error } = await supabase
    .from("movements")
    .select(MOVEMENT_SELECT)
    .eq("group_id", groupId)
    .eq("kind", "gasto_personal")
    .maybeSingle();
  if (error) throw error;
  return (data as MovementWithRefs | null) ?? null;
}
