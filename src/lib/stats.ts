import { PRICE_BUCKETS, priceBucket, roundMoney } from "./money";
import { nyDateString, sessionOf, SESSION_LABELS } from "./time";
import {
  MISTAKE_OPTIONS,
  RULES,
  SETUP_OPTIONS,
  type DailyCheck,
  type JournalTrade,
  type MistakeId,
  type SessionName,
  type TradeFilters,
} from "./types";

export type BreakdownRow = {
  id: string;
  label: string;
  pnl: number;
  trades: number;
  wins: number;
};

export type Summary = {
  closed: number;
  open: number;
  wins: number;
  losses: number;
  scratches: number;
  netPnl: number;
  winRate: number | null;
  averageWin: number | null;
  averageLoss: number | null;
  profitFactor: number | null;
  profitFactorLabel: string;
  expectancy: number | null;
  largestWin: number | null;
  largestLoss: number | null;
  fees: number;
};

export type RulesStats = {
  loggedDays: number;
  perfectDays: number;
  missedDays: number;
  pnlWhenAllKept: number;
  pnlWhenAnyMissed: number;
  pnlWhenNotLogged: number;
  missedByRule: Array<{ id: string; label: string; misses: number }>;
};

export function applyFilters(trades: JournalTrade[], filters: TradeFilters): JournalTrade[] {
  return trades.filter((trade) => {
    if (filters.account !== "all" && trade.accountType !== filters.account) return false;
    if (filters.symbol && trade.symbol !== filters.symbol.trim().toUpperCase()) return false;
    if (filters.setup && trade.setup !== filters.setup) return false;
    if (filters.mistake && !trade.mistakes.includes(filters.mistake as MistakeId)) return false;
    if (filters.sample === "hide" && trade.sample) return false;
    if (filters.sample === "only" && !trade.sample) return false;
    const day = nyDateString(new Date(trade.openedAt));
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    return true;
  });
}

function summarize(trades: JournalTrade[]): Summary {
  const open = trades.filter((trade) => trade.status === "open").length;
  const closedTrades = trades.filter((trade) => trade.status === "closed" && trade.netPnl != null);
  const nets = closedTrades.map((trade) => roundMoney(trade.netPnl ?? 0));
  const wins = nets.filter((net) => net > 0);
  const losses = nets.filter((net) => net < 0);
  const scratches = nets.filter((net) => net === 0);
  const netPnl = roundMoney(nets.reduce((sum, net) => sum + net, 0));
  const grossWin = wins.reduce((sum, net) => sum + net, 0);
  const grossLoss = Math.abs(losses.reduce((sum, net) => sum + net, 0));
  let profitFactor: number | null = null;
  let profitFactorLabel = "—";
  if (grossLoss > 0) {
    profitFactor = grossWin / grossLoss;
    profitFactorLabel = profitFactor.toFixed(2);
  } else if (wins.length > 0) profitFactorLabel = "No losses";
  return {
    closed: closedTrades.length,
    open,
    wins: wins.length,
    losses: losses.length,
    scratches: scratches.length,
    netPnl,
    winRate: closedTrades.length ? wins.length / closedTrades.length : null,
    averageWin: wins.length ? roundMoney(grossWin / wins.length) : null,
    averageLoss: losses.length ? roundMoney(losses.reduce((sum, net) => sum + net, 0) / losses.length) : null,
    profitFactor,
    profitFactorLabel,
    expectancy: closedTrades.length ? roundMoney(netPnl / closedTrades.length) : null,
    largestWin: wins.length ? Math.max(...wins) : null,
    largestLoss: losses.length ? Math.min(...losses) : null,
    fees: roundMoney(closedTrades.reduce((sum, trade) => sum + trade.fees, 0)),
  };
}

function rowsFrom(map: Map<string, { label: string; pnl: number; trades: number; wins: number }>, order?: string[]): BreakdownRow[] {
  const ids = order ?? [...map.keys()];
  return ids
    .filter((id) => map.has(id))
    .map((id) => {
      const row = map.get(id)!;
      return { id, label: row.label, pnl: roundMoney(row.pnl), trades: row.trades, wins: row.wins };
    });
}

function add(map: Map<string, { label: string; pnl: number; trades: number; wins: number }>, id: string, label: string, pnl: number) {
  const row = map.get(id) ?? { label, pnl: 0, trades: 0, wins: 0 };
  row.pnl += pnl;
  row.trades += 1;
  if (pnl > 0) row.wins += 1;
  map.set(id, row);
}

export function buildStats(trades: JournalTrade[], checks: DailyCheck[], filters: TradeFilters) {
  const filtered = applyFilters(trades, filters).sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const closed = filtered.filter((trade) => trade.status === "closed" && trade.netPnl != null);
  const summary = summarize(filtered);

  const setups = new Map<string, { label: string; pnl: number; trades: number; wins: number }>();
  const sessions = new Map<string, { label: string; pnl: number; trades: number; wins: number }>();
  for (const name of ["premarket", "open", "later"] as SessionName[]) {
    sessions.set(name, { label: SESSION_LABELS[name], pnl: 0, trades: 0, wins: 0 });
  }
  const prices = new Map<string, { label: string; pnl: number; trades: number; wins: number }>();
  for (const bucket of PRICE_BUCKETS) prices.set(bucket, { label: bucket, pnl: 0, trades: 0, wins: 0 });
  const mistakes = new Map<string, { label: string; pnl: number; trades: number; wins: number }>();

  for (const trade of closed) {
    const pnl = trade.netPnl ?? 0;
    const setup = SETUP_OPTIONS.find((item) => item.id === trade.setup);
    add(setups, trade.setup ?? "untagged", setup?.label ?? "No setup tag", pnl);
    if (trade.entryTimeKnown === false) add(sessions, "unrecorded", "Time not in the file", pnl);
    else {
      const session = sessionOf(new Date(trade.openedAt));
      add(sessions, session, SESSION_LABELS[session], pnl);
    }
    if (trade.averageEntry == null) add(prices, "No price", "No price", pnl);
    else {
      const bucket = priceBucket(trade.averageEntry);
      add(prices, bucket, bucket, pnl);
    }
    for (const tag of trade.mistakes) {
      const option = MISTAKE_OPTIONS.find((item) => item.id === tag);
      add(mistakes, tag, option?.label ?? tag, pnl);
    }
  }

  const byDay = new Map<string, number>();
  for (const trade of closed) {
    const day = nyDateString(new Date(trade.openedAt));
    byDay.set(day, roundMoney((byDay.get(day) ?? 0) + (trade.netPnl ?? 0)));
  }
  const checkByDay = new Map(checks.map((check) => [check.tradingDay, check]));
  let pnlWhenAllKept = 0;
  let pnlWhenAnyMissed = 0;
  let pnlWhenNotLogged = 0;
  let perfectDays = 0;
  let missedDays = 0;
  let loggedDays = 0;
  const missCounts = new Map<string, number>(RULES.map((rule) => [rule.id, 0]));
  for (const [day, pnl] of byDay) {
    const check = checkByDay.get(day);
    if (!check) {
      pnlWhenNotLogged = roundMoney(pnlWhenNotLogged + pnl);
      continue;
    }
    const values = RULES.map((rule) => check[rule.id]);
    const anyFalse = values.some((value) => value === false);
    const anyNull = values.some((value) => value == null);
    if (!anyFalse && !anyNull) {
      perfectDays += 1;
      loggedDays += 1;
      pnlWhenAllKept = roundMoney(pnlWhenAllKept + pnl);
    } else if (anyFalse) {
      missedDays += 1;
      loggedDays += 1;
      pnlWhenAnyMissed = roundMoney(pnlWhenAnyMissed + pnl);
      RULES.forEach((rule, index) => {
        if (values[index] === false) missCounts.set(rule.id, (missCounts.get(rule.id) ?? 0) + 1);
      });
    } else {
      pnlWhenNotLogged = roundMoney(pnlWhenNotLogged + pnl);
    }
  }

  const rules: RulesStats = {
    loggedDays,
    perfectDays,
    missedDays,
    pnlWhenAllKept,
    pnlWhenAnyMissed,
    pnlWhenNotLogged,
    missedByRule: RULES.map((rule) => ({ id: rule.id, label: rule.label, misses: missCounts.get(rule.id) ?? 0 })),
  };

  return {
    filtered,
    summary,
    bySetup: rowsFrom(setups).sort((a, b) => a.label.localeCompare(b.label)),
    bySession: rowsFrom(sessions, ["premarket", "open", "later", "unrecorded"]),
    byPrice: rowsFrom(prices, [...PRICE_BUCKETS, "No price"]),
    byMistake: rowsFrom(mistakes).sort((a, b) => a.pnl - b.pnl),
    rules,
    byDay,
  };
}
