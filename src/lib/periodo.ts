// Períodos rápidos para filtrar movimientos. Lógica pura para poder testearla.

export type Periodo = "mes" | "mes_anterior" | "3_meses" | "todo" | "personalizado";

export const PERIODOS: { id: Periodo; label: string }[] = [
  { id: "mes", label: "Este mes" },
  { id: "mes_anterior", label: "Mes anterior" },
  { id: "3_meses", label: "Últimos 3 meses" },
  { id: "todo", label: "Todo" },
  { id: "personalizado", label: "Personalizado" },
];

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Rango de fechas (inclusive) de un período. "Últimos 3 meses" = el mes en curso y los dos
 * anteriores, completos. "todo" y "personalizado" no tienen rango propio.
 */
export function rangoDePeriodo(p: Periodo, hoy = new Date()): { from: string; to: string } | null {
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  switch (p) {
    case "mes":
      return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
    case "mes_anterior":
      return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case "3_meses":
      return { from: iso(new Date(y, m - 2, 1)), to: iso(new Date(y, m + 1, 0)) };
    default:
      return null;
  }
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** Texto corto del período para el título de los totales ("noviembre 2026", etc.). */
export function nombreDePeriodo(p: Periodo, hoy = new Date()): string {
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  const mes = (d: Date) => `${MESES[d.getMonth()]} ${d.getFullYear()}`;
  switch (p) {
    case "mes":
      return mes(new Date(y, m, 1));
    case "mes_anterior":
      return mes(new Date(y, m - 1, 1));
    case "3_meses": {
      const ini = new Date(y, m - 2, 1);
      return ini.getFullYear() === y
        ? `${MESES[ini.getMonth()]} a ${MESES[m]} ${y}`
        : `${mes(ini)} a ${mes(new Date(y, m, 1))}`;
    }
    case "todo":
      return "todo el historial";
    default:
      return "el período elegido";
  }
}
