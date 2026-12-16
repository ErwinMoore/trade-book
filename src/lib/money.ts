import type { TradeSide } from "./types";

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function roundPx(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function formatUsd(n: number): string {
  const rounded = roundMoney(n);
  const abs = Math.abs(rounded).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (rounded < 0) return `−$${abs}`;
  if (rounded > 0) return `+$${abs}`;
  return `$${abs}`;
}

export function formatPx(n: number): string {
  return `$${roundPx(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function formatShares(n: number): string {
  const rounded = Math.round(n * 10000) / 10000;
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function riskPerShare(entry: number | null, stop: number | null): number | null {
  if (entry == null || stop == null || !Number.isFinite(stop) || !Number.isFinite(entry)) return null;
  const risk = Math.abs(entry - stop);
  if (risk < 0.0000001) return null;
  return risk;
}

export function resultMultiple(
  netPnl: number | null,
  entry: number | null,
  stop: number | null,
  quantity: number,
): number | null {
  if (netPnl == null || !(quantity > 0)) return null;
  const perShare = riskPerShare(entry, stop);
  if (perShare == null) return null;
  const dollars = perShare * quantity;
  if (!(dollars > 0)) return null;
  return netPnl / dollars;
}

export function formatMultiple(n: number): string {
  const rounded = Math.round(Math.abs(n) * 10) / 10;
  const text = rounded.toFixed(1);
  return text.endsWith(".0") ? text.slice(0, -2) : text;
}

/** Realized result against the planned stop. Never abbreviate this as R. */
export function riskPhrase(multiple: number | null): string | null {
  if (multiple == null || !Number.isFinite(multiple)) return null;
  const core = `${formatMultiple(multiple)}x your risk`;
  if (multiple < 0) return `lost ${core}`;
  return core;
}

export function stopOnWrongSide(side: TradeSide, entry: number | null, stop: number | null): boolean {
  if (entry == null || stop == null || !Number.isFinite(stop) || side === "unspecified") return false;
  if (side === "long") return stop >= entry;
  return stop <= entry;
}

export function priceBucket(price: number): string {
  if (price < 2) return "Under $2";
  if (price < 5) return "$2 to $5";
  if (price < 10) return "$5 to $10";
  if (price < 20) return "$10 to $20";
  return "$20 and higher";
}

export const PRICE_BUCKETS = ["Under $2", "$2 to $5", "$5 to $10", "$10 to $20", "$20 and higher"];

export function scoreTotal(card: {
  discipline: number;
  riskControl: number;
  consistency: number;
  patience: number;
  coachability: number;
  skill: number;
}): number {
  return card.discipline + card.riskControl + card.consistency + card.patience + card.coachability + card.skill;
}
