import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeftRight, ChevronDown, Minus, Plus } from "lucide-react";
import {
  createMovement,
  fmtDate,
  getGroupExpense,
  saveGastoPersonal,
  kindToType,
  listAccounts,
  listCategories,
  listEntities,
  listMovements,
  todayIso,
  updateMovement,
  KIND_LABELS,
  type MovementKind,
  type MovementWithRefs,
  type Entity,
} from "@/lib/finance-api";
import {
  kindForTab,
  moverKinds,
  rankCategoriesByUse,
  tabForKind,
  TOP_CATEGORIES,
  type FormTab,
} from "@/lib/form-logic";
import { useEntity } from "@/lib/entity-context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const TABS: { id: FormTab; label: string; icon: typeof Minus; active: string }[] = [
  {
    id: "gasto",
    label: "Gasto",
    icon: Minus,
    active: "border-expense bg-expense-soft text-expense",
  },
  {
    id: "ingreso",
    label: "Ingreso",
    icon: Plus,
    active: "border-income bg-income-soft text-income",
  },
  {
    id: "mover",
    label: "Mover plata",
    icon: ArrowLeftRight,
    active: "border-foreground/40 bg-muted text-foreground",
  },
];

const MOVER_LABELS: Partial<Record<MovementKind, string>> = {
  retiro_negocio: "Retiro / sueldo",
  transferencia: "Transferencia",
  pago_tarjeta: "Pago tarjeta",
  ahorro_inversion: "Ahorro / inversión",
};

// Última billetera usada por entidad: es solo una comodidad, si falla no pasa nada.
const lastAccountKey = (entityId: string) => `ultima-cuenta:${entityId}`;
function readLastAccount(entityId: string): string {
  try {
    return localStorage.getItem(lastAccountKey(entityId)) ?? "";
  } catch {
    return "";
  }
}
function saveLastAccount(entityId: string, accountId: string) {
  try {
    if (accountId) localStorage.setItem(lastAccountKey(entityId), accountId);
  } catch {
    /* sin almacenamiento local */
  }
}

function daysAgoIso(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

const label = "text-xs uppercase tracking-wider text-muted-foreground";
const chip = "rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-95";
const chipOff = "border-border bg-card text-muted-foreground";
const chipOn = "border-primary bg-primary text-primary-foreground";

interface Props {
  initial?: MovementWithRefs | null;
  defaultEntityId?: string;
  onSaved?: () => void;
  onSavedAndNew?: () => void;
  submitLabel?: string;
}

/**
 * Si se abre para editar el retiro automático de un gasto pagado con la billetera de un negocio,
 * se edita el gasto (el retiro se actualiza solo).
 */
export function MovementForm(props: Props) {
  const isAutoRetiro = !!props.initial?.group_id && props.initial.kind === "retiro_negocio";
  const groupId = props.initial?.group_id ?? "";
  const { data: gasto, isLoading } = useQuery({
    queryKey: ["movements", "grupo", groupId],
    queryFn: () => getGroupExpense(groupId),
    enabled: isAutoRetiro,
  });
  if (!isAutoRetiro) return <MovementFormInner {...props} />;
  if (isLoading) return <p className="text-sm text-muted-foreground">Cargando…</p>;
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
        Este retiro se creó solo al cargar un gasto personal pagado con la billetera del negocio.
        Editás el gasto y el retiro se actualiza solo.
      </p>
      <MovementFormInner {...props} initial={gasto ?? props.initial} />
    </div>
  );
}

function MovementFormInner({
  initial,
  defaultEntityId,
  onSaved,
  onSavedAndNew,
  submitLabel = "Registrar",
}: Props) {
  const qc = useQueryClient();
  const { activeEntityId: contextEntityId } = useEntity();
  const { data: accounts = [] } = useQuery({ queryKey: ["accounts"], queryFn: listAccounts });
  const { data: entities = [] } = useQuery({ queryKey: ["entities"], queryFn: listEntities });

  // Un retiro hacia Personal se carga "desde Personal": la base es el destino y el negocio se elige aparte.
  const initialIsRetiroToBase =
    initial?.kind === "retiro_negocio" && initial.to_entity?.type === "personal";

  // Entidad en la que se está cargando ("Cargando en: …")
  const [baseId, setBaseId] = useState<string>(
    (initialIsRetiroToBase ? initial?.to_entity_id : initial?.entity_id) ??
      defaultEntityId ??
      contextEntityId ??
      "",
  );
  // La otra entidad de un retiro o transferencia
  const [pickId, setPickId] = useState<string>(
    (initialIsRetiroToBase ? initial?.entity_id : initial?.to_entity_id) ?? "",
  );
  const [tab, setTab] = useState<FormTab>(tabForKind(initial?.kind as MovementKind | null));
  const [moverKind, setMoverKind] = useState<MovementKind | null>(
    tabForKind(initial?.kind as MovementKind | null) === "mover"
      ? (initial?.kind as MovementKind)
      : null,
  );
  const [amount, setAmount] = useState<string>(initial ? String(initial.amount) : "");
  const [categoryId, setCategoryId] = useState<string>(initial?.category_id ?? "");
  const [accountId, setAccountId] = useState<string>(initial?.account_id ?? "");
  const [date, setDate] = useState(initial?.date ?? todayIso());
  const [editingDate, setEditingDate] = useState(false);
  const [description, setDescription] = useState(initial?.description ?? "");
  // Notas ya no se pide; solo se muestra si un movimiento viejo la tiene.
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const showNotes = !!initial?.notes;
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [changingEntity, setChangingEntity] = useState(false);
  const [saveAndNew, setSaveAndNew] = useState(false);

  // Elegir la entidad base cuando cargan las entidades
  useEffect(() => {
    if (!baseId && entities.length > 0) {
      setBaseId(defaultEntityId ?? contextEntityId ?? entities[0].id);
    }
  }, [entities, baseId, defaultEntityId, contextEntityId]);

  const base: Entity | undefined = entities.find((e) => e.id === baseId);
  const baseType = base?.type ?? "personal";
  const kind = kindForTab(tab, baseType, moverKind);
  const type = kindToType(kind);
  const isIntercompany = kind === "retiro_negocio" || kind === "transferencia";
  const retiroToBase = kind === "retiro_negocio" && baseType === "personal";

  // Opciones para la otra entidad
  const pickOptions = entities.filter((e) => {
    if (e.id === baseId || !e.active) return false;
    if (retiroToBase) return e.type === "business"; // ¿de qué negocio sale?
    if (kind === "transferencia") return e.type === "business"; // ¿a qué negocio va?
    return true; // retiro desde un negocio: ¿a quién?
  });
  const defaultPick =
    kind === "retiro_negocio" && !retiroToBase
      ? (pickOptions.find((e) => e.type === "personal") ?? pickOptions[0])
      : pickOptions[0];
  const pick = pickOptions.find((e) => e.id === pickId) ?? defaultPick;

  const originId = isIntercompany ? (retiroToBase ? pick?.id : baseId) : baseId;
  const destId = isIntercompany ? (retiroToBase ? baseId : pick?.id) : undefined;

  // Categorías de la entidad de origen, las más usadas primero
  const { data: categories = [] } = useQuery({
    queryKey: ["categories", originId],
    queryFn: () => listCategories(originId || undefined),
  });
  const { data: recent = [] } = useQuery({
    queryKey: ["movements", "uso-formulario", originId],
    queryFn: () => listMovements({ entityId: originId, from: daysAgoIso(90) }),
    enabled: !!originId,
    staleTime: 5 * 60_000,
  });
  const rankedCategories = useMemo(() => {
    const valid = categories
      .filter((c) => c.active)
      .filter((c) => c.suggested_type === "both" || c.suggested_type === type);
    const order = rankCategoriesByUse(
      valid.map((c) => c.id),
      recent.filter((m) => m.kind === kind).map((m) => m.category_id),
    );
    return order.map((id) => valid.find((c) => c.id === id)!);
  }, [categories, recent, type, kind]);
  const visibleCategories = showAllCategories
    ? rankedCategories
    : (() => {
        const top = rankedCategories.slice(0, TOP_CATEGORIES);
        const selected = rankedCategories.find((c) => c.id === categoryId);
        return selected && !top.includes(selected) ? [...top, selected] : top;
      })();
  const hiddenCount = rankedCategories.length - visibleCategories.length;

  // Billeteras: en un retiro, las de la entidad que recibe; si no, las de la entidad de origen
  const accountEntityId = kind === "retiro_negocio" ? destId : originId;
  const ownAccounts = accounts.filter((a) => {
    if (!a.active) return false;
    if (!accountEntityId || !a.entity_id) return true;
    return a.entity_id === accountEntityId;
  });
  // Gasto personal: también se puede pagar con la billetera de un negocio
  const personalGasto = tab === "gasto" && baseType === "personal";
  const businessIds = new Set(entities.filter((e) => e.type === "business").map((e) => e.id));
  const businessAccounts = personalGasto
    ? accounts.filter((a) => a.active && !!a.entity_id && businessIds.has(a.entity_id))
    : [];
  const activeAccounts = [...ownAccounts, ...businessAccounts];
  const selectedAccount = accounts.find((a) => a.id === accountId);
  const payingBusiness =
    personalGasto && selectedAccount?.entity_id && businessIds.has(selectedAccount.entity_id)
      ? entities.find((e) => e.id === selectedAccount.entity_id)
      : undefined;
  // Un gasto que ya está atado a un retiro se guarda siempre por la función de la base
  const isGrouped = !!initial?.group_id;

  // Proponer la última billetera usada en esa entidad (solo al cargar uno nuevo)
  useEffect(() => {
    if (initial || !accountEntityId || activeAccounts.length === 0) return;
    if (activeAccounts.some((a) => a.id === accountId)) return;
    const last = readLastAccount(accountEntityId);
    setAccountId(activeAccounts.some((a) => a.id === last) ? last : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountEntityId, accounts]);

  // Si la categoría elegida no corresponde al nuevo tipo/entidad, se limpia
  useEffect(() => {
    if (!categoryId || categories.length === 0) return;
    // Al editar, no tocar la categoría original mientras no cambie el tipo
    if (initial && kind === initial.kind && categoryId === initial.category_id) return;
    if (!rankedCategories.some((c) => c.id === categoryId)) setCategoryId("");
  }, [rankedCategories, categories.length, categoryId, initial, kind]);

  const changeBase = (id: string) => {
    setBaseId(id);
    setPickId("");
    setChangingEntity(false);
  };

  const mut = useMutation({
    mutationFn: async () => {
      if (!date) throw new Error("La fecha es obligatoria");
      if (!categoryId) throw new Error("Elegí una categoría");
      const num = Number(amount);
      if (!num || num <= 0) throw new Error("El monto debe ser mayor a 0");
      if (isIntercompany && !destId)
        throw new Error(retiroToBase ? "Elegí de qué negocio sale" : "Elegí a dónde va la plata");
      if (isIntercompany && !originId) throw new Error("Elegí de qué negocio sale");
      const payload = {
        date,
        description: description.trim() || null,
        type,
        kind,
        category_id: categoryId,
        account_id: accountId || null,
        entity_id: originId || null,
        to_entity_id: isIntercompany ? destId || null : null,
        amount: num,
        notes: notes.trim() || null,
      };
      if (personalGasto && (payingBusiness || isGrouped)) {
        await saveGastoPersonal({
          id: initial?.id ?? null,
          personalEntityId: baseId,
          date,
          amount: num,
          categoryId,
          accountId: accountId || null,
          description: payload.description,
          notes: payload.notes,
        });
      } else if (initial) await updateMovement(initial.id, payload);
      else await createMovement(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["movements"] });
      toast.success(
        payingBusiness && !initial
          ? `Gasto registrado, con su retiro de ${payingBusiness.name}`
          : initial
            ? "Movimiento actualizado"
            : "Movimiento registrado",
      );
      if (accountEntityId) saveLastAccount(accountEntityId, accountId);
      if (!initial) {
        setDescription("");
        setAmount("");
        setNotes("");
        setCategoryId("");
        setDate(todayIso());
        setEditingDate(false);
        setShowAllCategories(false);
        if (saveAndNew) onSavedAndNew?.();
        else onSaved?.();
      } else {
        onSaved?.();
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSubmit = (andNew: boolean) => {
    setSaveAndNew(andNew);
    mut.mutate();
  };

  const isToday = date === todayIso();

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        handleSubmit(false);
      }}
    >
      {/* Cargando en */}
      {base && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => !isGrouped && setChangingEntity((v) => !v)}
            disabled={isGrouped}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            Cargando en
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: base.color }} />
              {base.name}
            </span>
            <ChevronDown className={cn("h-3.5 w-3.5 transition", changingEntity && "rotate-180")} />
          </button>
          {changingEntity && (
            <div className="flex flex-wrap gap-2">
              {entities
                .filter((e) => e.active || e.id === baseId)
                .map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => changeBase(e.id)}
                    className={cn(chip, e.id === baseId ? "text-white" : chipOff)}
                    style={
                      e.id === baseId
                        ? { backgroundColor: e.color, borderColor: e.color }
                        : undefined
                    }
                  >
                    {e.name}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Pestañas */}
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {TABS.map(({ id, label: text, icon: Icon, active }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            disabled={isGrouped && id !== tab}
            className={cn(
              "flex items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1 py-2.5 text-[13px] font-semibold transition active:scale-95",
              tab === id ? active : chipOff,
              isGrouped && id !== tab && "opacity-40",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {text}
          </button>
        ))}
      </div>

      {/* Mover plata: qué tipo y entre quiénes */}
      {tab === "mover" && (
        <div className="space-y-3 rounded-xl border border-dashed border-border p-3">
          <div className="flex flex-wrap gap-2">
            {moverKinds(baseType).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setMoverKind(k)}
                className={cn(chip, kind === k ? chipOn : chipOff)}
              >
                {MOVER_LABELS[k] ?? KIND_LABELS[k]}
              </button>
            ))}
          </div>
          {isIntercompany && (
            <div className="space-y-1">
              <Label className={label}>
                {retiroToBase
                  ? "¿De qué negocio sale?"
                  : kind === "transferencia"
                    ? "¿A qué negocio va?"
                    : "¿A quién va?"}
              </Label>
              {pickOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No hay otra entidad disponible. Podés crear una desde Perfil.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {pickOptions.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setPickId(e.id)}
                      className={cn(chip, pick?.id === e.id ? "text-white" : chipOff)}
                      style={
                        pick?.id === e.id
                          ? { backgroundColor: e.color, borderColor: e.color }
                          : undefined
                      }
                    >
                      {e.name}
                    </button>
                  ))}
                </div>
              )}
              {originId && destId && (
                <p className="text-xs text-muted-foreground">
                  Sale de {entities.find((e) => e.id === originId)?.name} y entra en{" "}
                  {entities.find((e) => e.id === destId)?.name}. No suma como gasto ni como ingreso.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Monto */}
      <div className="space-y-1">
        <Label htmlFor="amount" className={label}>
          Monto
        </Label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-bold text-muted-foreground">
            $
          </span>
          <Input
            id="amount"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="pl-8 text-2xl font-bold tabular-nums h-14"
            autoFocus={!initial}
          />
        </div>
      </div>

      {/* Categoría */}
      <div className="space-y-1">
        <Label className={label}>Categoría</Label>
        {rankedCategories.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No hay categorías para este tipo. Podés crearlas en Categorías.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {visibleCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                className={cn(chip, categoryId === c.id ? chipOn : chipOff)}
              >
                {c.name}
              </button>
            ))}
            {(hiddenCount > 0 || showAllCategories) && rankedCategories.length > TOP_CATEGORIES && (
              <button
                type="button"
                onClick={() => setShowAllCategories((v) => !v)}
                className={cn(
                  chip,
                  "border-dashed border-border bg-transparent text-muted-foreground",
                )}
              >
                {showAllCategories ? "Ver menos" : `Ver todas (${hiddenCount} más)`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Con qué pagaste */}
      {activeAccounts.length > 0 && (
        <div className="space-y-1">
          <Label className={label}>
            {kind === "retiro_negocio"
              ? "¿A qué cuenta entra?"
              : type === "income"
                ? "¿A qué cuenta entró?"
                : "¿Con qué pagaste?"}
          </Label>
          <div className="flex flex-wrap gap-2">
            {ownAccounts.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={accountId === a.id}
                onClick={() => setAccountId(accountId === a.id ? "" : a.id)}
                className={cn(chip, accountId === a.id ? chipOn : chipOff)}
              >
                {a.name}
              </button>
            ))}
          </div>
          {businessAccounts.length > 0 && (
            <>
              <p className="pt-2 text-xs text-muted-foreground">Billeteras de tus negocios</p>
              <div className="flex flex-wrap gap-2">
                {businessAccounts.map((a) => {
                  const biz = entities.find((e) => e.id === a.entity_id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      aria-pressed={accountId === a.id}
                      onClick={() => setAccountId(accountId === a.id ? "" : a.id)}
                      className={cn(chip, accountId === a.id ? chipOn : chipOff)}
                    >
                      {a.name}
                      {biz && <span className="font-normal opacity-75"> · {biz.name}</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {payingBusiness && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              También se registra un retiro de {payingBusiness.name} a {base?.name} por el mismo
              monto. En el negocio cuenta como retiro, no como gasto.
            </p>
          )}
          {isGrouped && !payingBusiness && (
            <p className="text-xs text-muted-foreground">
              Al guardar con esta billetera se borra el retiro automático del negocio.
            </p>
          )}
        </div>
      )}

      {/* Fecha */}
      <div className="space-y-1">
        <Label htmlFor="date" className={label}>
          Fecha
        </Label>
        {editingDate || !isToday ? (
          <Input
            id="date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-12"
            autoFocus={editingDate}
          />
        ) : (
          <button
            id="date"
            type="button"
            onClick={() => setEditingDate(true)}
            className={cn(chip, chipOff, "flex items-center gap-2")}
          >
            <span className="text-foreground">Hoy, {fmtDate(date)}</span>
            <span className="font-normal underline">cambiar</span>
          </button>
        )}
      </div>

      {/* Descripción */}
      <div className="space-y-1">
        <Label htmlFor="description" className={label}>
          Descripción
        </Label>
        <Input
          id="description"
          placeholder="Opcional"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="h-12"
        />
      </div>

      {/* Notas: solo en movimientos viejos que ya tenían */}
      {showNotes && (
        <div className="space-y-1">
          <Label htmlFor="notes" className={label}>
            Notas
          </Label>
          <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </div>
      )}

      {/* Acciones */}
      <div className="flex gap-2 pt-1">
        <Button
          type="submit"
          disabled={mut.isPending}
          className="h-12 flex-1 text-base font-semibold"
        >
          {mut.isPending ? "Guardando…" : submitLabel}
        </Button>
        {!initial && (
          <Button
            type="button"
            variant="outline"
            disabled={mut.isPending}
            className="h-12 whitespace-nowrap px-4 text-sm"
            onClick={() => handleSubmit(true)}
          >
            + Otro
          </Button>
        )}
      </div>
    </form>
  );
}
