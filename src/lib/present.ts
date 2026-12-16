import { priceBucket, resultMultiple, riskPerShare, riskPhrase, roundMoney, scoreTotal } from "./money";
import { nyDateString, nyStamp, sessionOf, SESSION_LABELS } from "./time";
import { MISTAKE_OPTIONS, SETUP_OPTIONS, type JournalTrade, type Scorecard } from "./types";

export function presentTrade(trade: JournalTrade, screenshotIds: string[] = []) {
  const multiple =
    trade.status === "closed"
      ? resultMultiple(trade.netPnl, trade.averageEntry, trade.plannedStop, trade.quantity)
      : null;
  const perShare = riskPerShare(trade.averageEntry, trade.plannedStop);
  const entryKnown = trade.averageEntry != null;
  const setup = SETUP_OPTIONS.find((item) => item.id === trade.setup);
  return {
    id: trade.id,
    symbol: trade.symbol,
    side: trade.side,
    accountType: trade.accountType,
    status: trade.status,
    broker: trade.broker,
    openedAt: trade.openedAt,
    openedAtNewYork: nyStamp(new Date(trade.openedAt)),
    tradingDayNewYork: nyDateString(new Date(trade.openedAt)),
    closedAt: trade.closedAt,
    closedAtNewYork: trade.closedAt ? nyStamp(new Date(trade.closedAt)) : null,
    session: sessionOf(new Date(trade.openedAt)),
    sessionLabel: SESSION_LABELS[sessionOf(new Date(trade.openedAt))],
    priceBucket: entryKnown && trade.averageEntry != null ? priceBucket(trade.averageEntry) : null,
    tags: trade.tags,
    entryTimeKnown: trade.entryTimeKnown,
    quantity: trade.quantity,
    openQuantity: trade.openQuantity,
    averageEntry: trade.averageEntry,
    averageExit: trade.averageExit,
    fees: trade.fees,
    netPnl: trade.netPnl,
    plannedStop: trade.plannedStop,
    riskPerShare: perShare == null ? null : roundMoney(perShare * 10000) / 10000,
    plannedRiskDollars: perShare == null ? null : roundMoney(perShare * trade.quantity),
    resultMultiple: multiple,
    resultPhrase: riskPhrase(multiple),
    setup: trade.setup,
    setupLabel: setup?.label ?? null,
    mistakes: trade.mistakes,
    mistakeLabels: trade.mistakes.map((id) => MISTAKE_OPTIONS.find((item) => item.id === id)?.label ?? id),
    notes: trade.notes,
    sample: trade.sample,
    legs: trade.legs,
    screenshots: screenshotIds.map((id) => ({ id, path: `/api/screenshots/${id}` })),
  };
}

export function presentScorecard(card: Scorecard) {
  return { ...card, total: scoreTotal(card), goal: 45 };
}

export const DISPLAY_CONTRACT = {
  timezone: "America/New_York",
  pnlEmoji: "Use a green circle emoji on a gain and a red circle emoji on a loss, and only on dollar P&L.",
  riskLanguage: "Say 2x your risk or 2-to-1 reward to risk. Never abbreviate risk as R.",
};
