import { parseCsv, parseNumber, parseSide } from "./csv";
import { fillExternalId, groupRoundTrips } from "./grouping";
import { roundMoney, roundPx } from "./money";
import { nyToUtc, parseBrokerTimestamp } from "./time";
import type { AccountType, Leg, NormalizedFill } from "./types";

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Untagged Tradervue rows before this New York date are paper. On or after it, they are real money. */
export const REAL_MONEY_CUTOFF = "2026-11-18";

export const HISTORY_VERSION = "2";

export type HistoryTrade = {
  key: string;
  broker: "tradervue" | "webull";
  accountType: AccountType;
  symbol: string;
  side: "long" | "short" | "unspecified";
  status: "open" | "closed";
  quantity: number;
  openQuantity: number;
  averageEntry: number | null;
  averageExit: number | null;
  fees: number;
  netPnl: number | null;
  openedAt: string;
  closedAt: string | null;
  notes: string;
  tags: string;
  executionCount: number | null;
  entryTimeKnown: boolean;
  legs: Leg[];
};

export type HistoryBook = {
  trades: HistoryTrade[];
  fills: NormalizedFill[];
  matched: number;
  unmatched: number;
};

export function accountTypeFromTags(tags: string, isoDate: string): AccountType {
  const parts = tags
    .split(/[,;/|]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (parts.some((part) => part === "real money" || part.includes("real money"))) return "real";
  if (parts.some((part) => part === "sim" || part === "simulation" || part === "simulated" || part === "paper" || part.startsWith("sim "))) {
    return "paper";
  }
  return isoDate >= REAL_MONEY_CUTOFF ? "real" : "paper";
}

export function parseSummaryDate(raw: string): string {
  const text = raw.trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return text;
  const match = text.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (!match) throw new Error(`Unrecognized trade date: ${raw}`);
  const month = MONTHS[match[2].slice(0, 3).toLowerCase()];
  if (!month) throw new Error(`Unrecognized trade date: ${raw}`);
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

function noon(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return nyToUtc(year, month, day, 12, 0, 0).toISOString();
}

function pnlNumber(raw: string): number {
  const value = parseNumber(raw);
  if (value == null) throw new Error(`Unrecognized P&L: ${raw}`);
  return roundMoney(value);
}

/**
 * Tradervue summary rows have a result and a volume, not entry or exit prices.
 * Identical rows stay distinct via an occurrence count, and the same file always
 * produces the same keys.
 */
export function parseTradervueSummaries(csv: string): HistoryTrade[] {
  const table = parseCsv(csv);
  if (table.length < 2) return [];
  const headers = table[0].map((header) => header.trim().toLowerCase());
  const index = (name: string) => headers.indexOf(name);
  const cell = (row: string[], name: string) => (row[index(name)] ?? "").trim();
  const seen = new Map<string, number>();
  const trades: HistoryTrade[] = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const isoDate = parseSummaryDate(cell(row, "date"));
    const symbol = cell(row, "symbol").toUpperCase();
    const volume = parseNumber(cell(row, "volume"));
    const executions = parseNumber(cell(row, "executions"));
    const pnl = pnlNumber(cell(row, "pnl"));
    const status = cell(row, "status").toLowerCase() === "open" ? "open" : "closed";
    const notes = cell(row, "notes");
    const tags = cell(row, "tags");
    if (!symbol || volume == null || !(volume > 0)) continue;
    const fingerprint = [isoDate, symbol, volume, executions ?? "", pnl.toFixed(2), notes, tags].join("|");
    const occurrence = (seen.get(fingerprint) ?? 0) + 1;
    seen.set(fingerprint, occurrence);
    trades.push({
      key: `tv|${fingerprint}|${occurrence}`,
      broker: "tradervue",
      accountType: accountTypeFromTags(tags, isoDate),
      symbol,
      side: "unspecified",
      status,
      quantity: volume,
      openQuantity: status === "open" ? volume : 0,
      averageEntry: null,
      averageExit: null,
      fees: 0,
      netPnl: pnl,
      openedAt: noon(isoDate),
      closedAt: status === "closed" ? noon(isoDate) : null,
      notes,
      tags,
      executionCount: executions == null ? null : executions,
      entryTimeKnown: false,
      legs: [],
    });
  }
  return trades;
}

export function parseWebullFills(csv: string): NormalizedFill[] {
  const table = parseCsv(csv);
  if (table.length < 2) return [];
  const headers = table[0].map((header) => header.trim().toLowerCase());
  const index = (name: string) => headers.indexOf(name);
  const cell = (row: string[], name: string) => (row[index(name)] ?? "").trim();
  const seen = new Set<string>();
  const fills: NormalizedFill[] = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const orderId = cell(row, "order_id");
    if (!orderId || seen.has(orderId)) continue;
    const symbol = cell(row, "symbol").toUpperCase();
    const side = parseSide(cell(row, "side"));
    const quantity = parseNumber(cell(row, "qty"));
    const price = parseNumber(cell(row, "price"));
    const fee = parseNumber(cell(row, "fee")) ?? 0;
    const when = parseBrokerTimestamp(cell(row, "filled_time_et"));
    if (!symbol || !side || quantity == null || !(quantity > 0) || price == null || price <= 0 || !when) continue;
    seen.add(orderId);
    const draft = {
      broker: "webull" as const,
      accountKey: "real",
      symbol,
      side,
      quantity,
      price,
      filledAt: when,
      orderId,
    };
    fills.push({
      ...draft,
      externalId: fillExternalId(draft),
      accountType: "real",
      fee: roundMoney(fee),
    });
  }
  return fills;
}

function fillVolume(legs: Leg[]): number {
  return legs.reduce((sum, leg) => sum + leg.quantity, 0);
}

/**
 * Attach Webull round trips to the Tradervue summary of the same trade.
 * Volume in the summary is every share printed, entry and exit together.
 */
export function buildHistory(tradervueCsv: string, fillsCsv: string): HistoryBook {
  const trades = parseTradervueSummaries(tradervueCsv);
  const fills = parseWebullFills(fillsCsv);
  const trips = groupRoundTrips(fills);
  const used = new Set<string>();
  let matched = 0;
  let unmatched = 0;
  for (const trip of trips) {
    const nyDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(trip.openedAt));
    const volume = fillVolume(trip.legs);
    const summary = trades.find((trade) => {
      if (used.has(trade.key) || trade.symbol !== trip.symbol) return false;
      const tradeDay = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(trade.openedAt));
      return tradeDay === nyDay && trade.executionCount === trip.legs.length && trade.quantity === volume;
    });
    if (!summary) {
      unmatched += 1;
      trades.push({
        key: `webull|${trip.key}`,
        broker: "webull",
        accountType: "real",
        symbol: trip.symbol,
        side: trip.side,
        status: trip.status,
        quantity: trip.quantity,
        openQuantity: trip.openQuantity,
        averageEntry: trip.averageEntry,
        averageExit: trip.averageExit,
        fees: trip.fees,
        netPnl: trip.netPnl,
        openedAt: trip.openedAt,
        closedAt: trip.closedAt,
        notes: "",
        tags: "real money",
        executionCount: trip.legs.length,
        entryTimeKnown: true,
        legs: trip.legs,
      });
      continue;
    }
    used.add(summary.key);
    matched += 1;
    summary.side = trip.side;
    summary.quantity = trip.quantity;
    summary.openQuantity = trip.openQuantity;
    summary.averageEntry = trip.averageEntry == null ? null : roundPx(trip.averageEntry);
    summary.averageExit = trip.averageExit == null ? null : roundPx(trip.averageExit);
    summary.fees = trip.fees;
    summary.openedAt = trip.openedAt;
    summary.closedAt = trip.closedAt ?? summary.closedAt;
    summary.entryTimeKnown = true;
    summary.legs = trip.legs;
    summary.status = trip.status;
  }
  return { trades, fills, matched, unmatched };
}
