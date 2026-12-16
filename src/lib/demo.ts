import { roundMoney } from "./money";
import { nyToUtc } from "./time";
import type { AccountType, DailyCheck, Leg, MistakeId, Scorecard, SetupId, TradeSide } from "./types";

export type SampleTrade = {
  id: string;
  symbol: string;
  side: TradeSide;
  accountType: AccountType;
  quantity: number;
  averageEntry: number;
  averageExit: number | null;
  fees: number;
  netPnl: number | null;
  plannedStop: number | null;
  setup: SetupId | null;
  mistakes: MistakeId[];
  notes: string;
  openedAt: string;
  closedAt: string | null;
  legs: Leg[];
  status: "open" | "closed";
};

type Draft = {
  id: string;
  symbol: string;
  side: TradeSide;
  accountType: AccountType;
  fees: number;
  stop: number | null;
  setup: SetupId | null;
  mistakes: MistakeId[];
  notes: string;
  legs: Array<{ side: "buy" | "sell"; quantity: number; price: number; fee: number; at: string }>;
};

function at(date: string, time: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return nyToUtc(year, month, day, hour, minute, 0).toISOString();
}

function fromDraft(draft: Draft): SampleTrade {
  const opens = draft.legs.filter((leg) => (draft.side === "long" ? leg.side === "buy" : leg.side === "sell"));
  const closes = draft.legs.filter((leg) => (draft.side === "long" ? leg.side === "sell" : leg.side === "buy"));
  const quantity = opens.reduce((sum, leg) => sum + leg.quantity, 0);
  const entryNotional = opens.reduce((sum, leg) => sum + leg.quantity * leg.price, 0);
  const closed = closes.reduce((sum, leg) => sum + leg.quantity, 0) >= quantity - 1e-6 && closes.length > 0;
  const buy = draft.legs.filter((leg) => leg.side === "buy").reduce((sum, leg) => sum + leg.quantity * leg.price, 0);
  const sell = draft.legs.filter((leg) => leg.side === "sell").reduce((sum, leg) => sum + leg.quantity * leg.price, 0);
  const fees = roundMoney(draft.legs.reduce((sum, leg) => sum + leg.fee, 0));
  if (Math.abs(fees - draft.fees) > 0.001) throw new Error(`Sample fee mismatch on ${draft.id}`);
  const legs: Leg[] = draft.legs.map((leg, index) => ({
    externalId: `sample|${draft.id}|${index}`,
    side: leg.side,
    quantity: leg.quantity,
    price: leg.price,
    fee: leg.fee,
    filledAt: at(leg.at.slice(0, 10), leg.at.slice(11)),
  }));
  return {
    id: draft.id,
    symbol: draft.symbol,
    side: draft.side,
    accountType: draft.accountType,
    quantity,
    averageEntry: Math.round((entryNotional / quantity) * 10000) / 10000,
    averageExit: closed ? Math.round((closes.reduce((sum, leg) => sum + leg.quantity * leg.price, 0) / closedQty(closes)) * 10000) / 10000 : null,
    fees,
    netPnl: closed ? roundMoney(sell - buy - fees) : null,
    plannedStop: draft.stop,
    setup: draft.setup,
    mistakes: draft.mistakes,
    notes: draft.notes,
    status: closed ? "closed" : "open",
    openedAt: legs[0].filledAt,
    closedAt: closed ? legs[legs.length - 1].filledAt : null,
    legs,
  };
}

function closedQty(legs: Draft["legs"]): number {
  return legs.reduce((sum, leg) => sum + leg.quantity, 0);
}

const DRAFTS: Draft[] = [
  {
    id: "sample-soun-1208",
    symbol: "SOUN",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 3.92,
    setup: "bull_flag",
    mistakes: [],
    notes: "Sample. Scaled in on the second push after the flag held.",
    legs: [
      { side: "buy", quantity: 200, price: 4.1, fee: 0, at: "2026-12-08 09:31" },
      { side: "buy", quantity: 100, price: 4.16, fee: 0, at: "2026-12-08 09:34" },
      { side: "sell", quantity: 300, price: 4.58, fee: 0, at: "2026-12-08 09:47" },
    ],
  },
  {
    id: "sample-bbai-1208",
    symbol: "BBAI",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 3.22,
    setup: "other",
    mistakes: ["chased", "oversized"],
    notes: "Sample. Bought the extension after the high of day.",
    legs: [
      { side: "buy", quantity: 800, price: 3.4, fee: 0, at: "2026-12-08 10:16" },
      { side: "sell", quantity: 800, price: 3.05, fee: 0, at: "2026-12-08 10:22" },
    ],
  },
  {
    id: "sample-achr-1209",
    symbol: "ACHR",
    side: "long",
    accountType: "paper",
    fees: 1.2,
    stop: 8.15,
    setup: "vwap_reclaim",
    mistakes: [],
    notes: "Sample. Premarket reclaim, sold into the push.",
    legs: [
      { side: "buy", quantity: 150, price: 8.4, fee: 0, at: "2026-12-09 07:48" },
      { side: "sell", quantity: 150, price: 8.95, fee: 1.2, at: "2026-12-09 08:05" },
    ],
  },
  {
    id: "sample-rgti-1209",
    symbol: "RGTI",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: null,
    setup: null,
    mistakes: ["boredom_trade", "no_stop"],
    notes: "Sample. Took it because the tape was quiet.",
    legs: [
      { side: "buy", quantity: 200, price: 6.7, fee: 0, at: "2026-12-09 11:06" },
      { side: "sell", quantity: 200, price: 6.4, fee: 0, at: "2026-12-09 11:18" },
    ],
  },
  {
    id: "sample-qubt-1210",
    symbol: "QUBT",
    side: "long",
    accountType: "real",
    fees: 2,
    stop: 4.95,
    setup: "micro_pullback",
    mistakes: [],
    notes: "Sample. Real-money size, one lot.",
    legs: [
      { side: "buy", quantity: 100, price: 5.1, fee: 1, at: "2026-12-10 09:36" },
      { side: "sell", quantity: 100, price: 5.42, fee: 1, at: "2026-12-10 09:44" },
    ],
  },
  {
    id: "sample-nvts-1210",
    symbol: "NVTS",
    side: "short",
    accountType: "paper",
    fees: 0,
    stop: 2.98,
    setup: "other",
    mistakes: ["broke_daily_cap"],
    notes: "Sample. Third loss of the morning. The daily cap was already hit.",
    legs: [
      { side: "sell", quantity: 400, price: 2.8, fee: 0, at: "2026-12-10 09:48" },
      { side: "buy", quantity: 400, price: 3.1, fee: 0, at: "2026-12-10 09:55" },
    ],
  },
  {
    id: "sample-soun-1211",
    symbol: "SOUN",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 4.6,
    setup: "first_candle_new_high",
    mistakes: ["early_exit"],
    notes: "Sample. First candle made a new high. Sold the first pop.",
    legs: [
      { side: "buy", quantity: 200, price: 4.8, fee: 0, at: "2026-12-11 09:33" },
      { side: "sell", quantity: 200, price: 5.02, fee: 0, at: "2026-12-11 09:41" },
    ],
  },
  {
    id: "sample-bbai-1211",
    symbol: "BBAI",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 2.95,
    setup: "bull_flag",
    mistakes: ["held_too_long"],
    notes: "Sample. Flag worked, then gave it all back.",
    legs: [
      { side: "buy", quantity: 300, price: 3.15, fee: 0, at: "2026-12-11 10:42" },
      { side: "sell", quantity: 300, price: 2.9, fee: 0, at: "2026-12-11 11:10" },
    ],
  },
  {
    id: "sample-atos-1214",
    symbol: "ATOS",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 1.7,
    setup: "micro_pullback",
    mistakes: [],
    notes: "Sample. Premarket flag under $2.",
    legs: [
      { side: "buy", quantity: 600, price: 1.84, fee: 0, at: "2026-12-14 07:15" },
      { side: "sell", quantity: 600, price: 2.05, fee: 0, at: "2026-12-14 07:28" },
    ],
  },
  {
    id: "sample-ibrx-1214",
    symbol: "IBRX",
    side: "long",
    accountType: "paper",
    fees: 0,
    stop: 4.26,
    setup: "bull_flag",
    mistakes: [],
    notes: "Sample. Still open, so it stays out of the P&L totals.",
    legs: [{ side: "buy", quantity: 120, price: 4.48, fee: 0, at: "2026-12-14 09:37" }],
  },
];

export function sampleTrades(): SampleTrade[] {
  return DRAFTS.map(fromDraft);
}

export function sampleChecks(): DailyCheck[] {
  return [
    {
      tradingDay: "2026-12-08",
      stopAfterFill: true,
      noChasing: false,
      waitedForNewHigh: true,
      stoppedAfterTwo: true,
      positionHalfAccount: false,
      sample: true,
    },
    {
      tradingDay: "2026-12-09",
      stopAfterFill: true,
      noChasing: true,
      waitedForNewHigh: false,
      stoppedAfterTwo: true,
      positionHalfAccount: true,
      sample: true,
    },
    {
      tradingDay: "2026-12-10",
      stopAfterFill: true,
      noChasing: true,
      waitedForNewHigh: true,
      stoppedAfterTwo: false,
      positionHalfAccount: true,
      sample: true,
    },
    {
      tradingDay: "2026-12-11",
      stopAfterFill: true,
      noChasing: true,
      waitedForNewHigh: true,
      stoppedAfterTwo: true,
      positionHalfAccount: true,
      sample: true,
    },
  ];
}

export function sampleScorecards(): Scorecard[] {
  return [
    {
      weekEnding: "2026-12-04",
      discipline: 3,
      riskControl: 3,
      consistency: 2,
      patience: 4,
      coachability: 7,
      skill: 3,
      kind: "demo",
    },
    {
      weekEnding: "2026-12-11",
      discipline: 4,
      riskControl: 3,
      consistency: 3,
      patience: 3,
      coachability: 8,
      skill: 4,
      kind: "baseline",
    },
  ];
}

export const BASELINE_WEEK = "2026-12-11";
