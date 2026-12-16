export type AccountType = "real" | "paper";
export type FillSide = "buy" | "sell";
export type TradeSide = "long" | "short" | "unspecified";
export type DataStage = "production" | "preview";

export const SETUP_OPTIONS = [
  { id: "bull_flag", label: "Bull flag" },
  { id: "micro_pullback", label: "Micro pullback" },
  { id: "vwap_reclaim", label: "VWAP reclaim" },
  { id: "first_candle_new_high", label: "First candle to make a new high" },
  { id: "other", label: "Other" },
] as const;

export const MISTAKE_OPTIONS = [
  { id: "chased", label: "Chased" },
  { id: "no_stop", label: "No stop" },
  { id: "oversized", label: "Oversized" },
  { id: "boredom_trade", label: "Boredom trade" },
  { id: "broke_daily_cap", label: "Broke daily cap" },
  { id: "early_exit", label: "Early exit" },
  { id: "held_too_long", label: "Held too long" },
] as const;

export const RULES = [
  { id: "stopAfterFill", column: "stop_after_fill", label: "Stop in right after the fill" },
  { id: "noChasing", column: "no_chasing", label: "No chasing" },
  {
    id: "waitedForNewHigh",
    column: "waited_for_new_high",
    label: "Waited for the first candle to make a new high",
  },
  {
    id: "stoppedAfterTwo",
    column: "stopped_after_two",
    label: "Stopped after 2 losses or 2 times your risk lost",
  },
  {
    id: "positionHalfAccount",
    column: "position_half_account",
    label: "Position at most half the account",
  },
] as const;

export type SetupId = (typeof SETUP_OPTIONS)[number]["id"];
export type MistakeId = (typeof MISTAKE_OPTIONS)[number]["id"];
export type RuleId = (typeof RULES)[number]["id"];
export type BrokerName = "webull" | "moomoo" | "lightspeed" | "tradervue" | "generic" | "manual";
export type SessionName = "premarket" | "open" | "later";

export type Leg = {
  externalId: string;
  side: FillSide;
  quantity: number;
  price: number;
  fee: number;
  filledAt: string;
};

export type NormalizedFill = {
  externalId: string;
  broker: BrokerName;
  accountKey: string;
  accountType: AccountType;
  symbol: string;
  side: FillSide;
  quantity: number;
  price: number;
  fee: number;
  filledAt: string;
  note?: string;
  setup?: SetupId | null;
  mistakes?: MistakeId[];
};

export type RoundTrip = {
  key: string;
  broker: BrokerName;
  accountKey: string;
  accountType: AccountType;
  symbol: string;
  side: TradeSide;
  status: "open" | "closed";
  quantity: number;
  openQuantity: number;
  averageEntry: number | null;
  averageExit: number | null;
  fees: number;
  netPnl: number | null;
  openedAt: string;
  closedAt: string | null;
  legs: Leg[];
  note: string;
  setup: SetupId | null;
  mistakes: MistakeId[];
};

export type JournalTrade = RoundTrip & {
  id: string;
  plannedStop: number | null;
  notes: string;
  tags: string;
  executionCount: number | null;
  entryTimeKnown: boolean;
  sample: boolean;
  source: "import" | "manual";
};

export type DailyCheck = {
  tradingDay: string;
  stopAfterFill: boolean | null;
  noChasing: boolean | null;
  waitedForNewHigh: boolean | null;
  stoppedAfterTwo: boolean | null;
  positionHalfAccount: boolean | null;
  sample: boolean;
};

export type Scorecard = {
  weekEnding: string;
  discipline: number;
  riskControl: number;
  consistency: number;
  patience: number;
  coachability: number;
  skill: number;
  kind: "baseline" | "demo" | "user";
};

export const SCORE_FIELDS = [
  { id: "discipline", label: "Discipline", floor: 8 },
  { id: "riskControl", label: "Risk control", floor: 9 },
  { id: "consistency", label: "Consistency", floor: 7 },
  { id: "patience", label: "Patience", floor: 7 },
  { id: "coachability", label: "Coachability", floor: 7 },
  { id: "skill", label: "Skill", floor: 6 },
] as const;

export const SCORE_GOAL = 45;

export type ScoreField = (typeof SCORE_FIELDS)[number]["id"];

export type TradeFilters = {
  account: "all" | AccountType;
  from: string;
  to: string;
  setup: string;
  symbol: string;
  mistake: string;
  sample: "all" | "hide" | "only";
};

export const EMPTY_FILTERS: TradeFilters = {
  account: "all",
  from: "",
  to: "",
  setup: "",
  symbol: "",
  mistake: "",
  sample: "all",
};
