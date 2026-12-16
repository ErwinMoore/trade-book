import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "./db";
import { buildHistory, HISTORY_VERSION, type HistoryTrade } from "./history";
import { sampleChecks, sampleScorecards, sampleTrades } from "./demo";
import { planImport, type ExistingTrip } from "./grouping";
import { executionChanged, type ManualDraft } from "./manual";
import { roundPx } from "./money";
import type {
  AccountType,
  BrokerName,
  DailyCheck,
  DataStage,
  JournalTrade,
  Leg,
  MistakeId,
  NormalizedFill,
  RuleId,
  Scorecard,
  SetupId,
  TradeSide,
} from "./types";
import { MISTAKE_OPTIONS } from "./types";
import { UserError } from "./errors";

const seeding = new Map<string, Promise<void>>();

export function ensureSeed(stage: DataStage): Promise<void> {
  const current = seeding.get(stage);
  if (current) return current;
  const job = seedStage(stage)
    .then(() => importBundledHistory(stage))
    .then(() => undefined)
    .finally(() => seeding.delete(stage));
  seeding.set(stage, job);
  return job;
}

async function seedStage(stage: DataStage): Promise<void> {
  const existing = await sql<{ value: string }>(
    "select value from app_meta where stage = $1 and key = 'seed_version'",
    [stage],
  );
  if (existing.length > 0) return;
  const history = await sql<{ value: string }>(
    "select value from app_meta where stage = $1 and key = 'history_imported'",
    [stage],
  );
  await sql("begin");
  try {
    const again = await sql<{ value: string }>(
      "select value from app_meta where stage = $1 and key = 'seed_version'",
      [stage],
    );
    if (again.length === 0) {
      if (history[0]?.value === HISTORY_VERSION) await insertBaseline(stage);
      else await insertSample(stage);
      await sql("insert into app_meta (stage, key, value) values ($1, 'seed_version', '1')", [stage]);
    }
    await sql("commit");
  } catch (error) {
    await sql("rollback");
    const message = error instanceof Error ? error.message : "";
    if (!/duplicate key|unique/i.test(message)) throw error;
  }
}

async function insertBaseline(stage: DataStage): Promise<void> {
  for (const card of sampleScorecards()) {
    if (card.kind !== "baseline") continue;
    await sql(
      `insert into scorecards (
        stage, week_ending, discipline, risk_control, consistency, patience, coachability, skill, kind
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (stage, week_ending) do nothing`,
      [
        stage,
        card.weekEnding,
        card.discipline,
        card.riskControl,
        card.consistency,
        card.patience,
        card.coachability,
        card.skill,
        card.kind,
      ],
    );
  }
}

async function insertSample(stage: DataStage): Promise<void> {
  for (const trade of sampleTrades()) {
    const rowId = stage === "preview" ? `preview-${trade.id}` : trade.id;
    await sql(
      `insert into trades (
        id, stage, round_trip_key, broker, account_key, account_type, symbol, side, status,
        quantity, open_quantity, average_entry, average_exit, fees, net_pnl, planned_stop,
        setup, notes, opened_at, closed_at, legs, sample, source
      ) values (
        $1,$2,$3,'manual','',$4,$5,$6,$7,
        $8,$9,$10,$11,$12,$13,$14,
        $15,$16,$17,$18,$19::jsonb,true,'import'
      ) on conflict (stage, round_trip_key) do nothing`,
      [
        rowId,
        stage,
        rowId,
        trade.accountType,
        trade.symbol,
        trade.side,
        trade.averageExit == null ? "open" : "closed",
        trade.quantity,
        trade.averageExit == null ? trade.quantity : 0,
        trade.averageEntry,
        trade.averageExit,
        trade.fees,
        trade.netPnl,
        trade.plannedStop,
        trade.setup,
        trade.notes,
        trade.openedAt,
        trade.closedAt,
        JSON.stringify(trade.legs),
      ],
    );
    for (const tag of trade.mistakes) {
      await sql(
        "insert into trade_mistakes (trade_id, tag) values ($1, $2) on conflict do nothing",
        [rowId, tag],
      );
    }
  }
  for (const check of sampleChecks()) {
    await sql(
      `insert into daily_checks (
        stage, trading_day, stop_after_fill, no_chasing, waited_for_new_high,
        stopped_after_two, position_half_account, sample
      ) values ($1,$2,$3,$4,$5,$6,$7,true)
      on conflict (stage, trading_day) do nothing`,
      [
        stage,
        check.tradingDay,
        check.stopAfterFill,
        check.noChasing,
        check.waitedForNewHigh,
        check.stoppedAfterTwo,
        check.positionHalfAccount,
      ],
    );
  }
  for (const card of sampleScorecards()) {
    await sql(
      `insert into scorecards (
        stage, week_ending, discipline, risk_control, consistency, patience, coachability, skill, kind
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      on conflict (stage, week_ending) do nothing`,
      [
        stage,
        card.weekEnding,
        card.discipline,
        card.riskControl,
        card.consistency,
        card.patience,
        card.coachability,
        card.skill,
        card.kind,
      ],
    );
  }
}

type TradeRow = {
  id: string;
  round_trip_key: string;
  broker: string;
  account_key: string;
  account_type: string;
  symbol: string;
  side: string;
  status: string;
  quantity: number;
  open_quantity: number;
  average_entry: number | null;
  tags?: string;
  execution_count?: number | null;
  entry_time_known?: boolean | null;
  average_exit: number | null;
  fees: number;
  net_pnl: number | null;
  planned_stop: number | null;
  setup: string | null;
  notes: string;
  opened_at: unknown;
  closed_at: unknown;
  legs: unknown;
  sample: boolean;
  source: string;
};

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}

function asIsoOrNull(value: unknown): string | null {
  if (value == null) return null;
  return asIso(value);
}

function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value);
}

function asNumberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = asNumber(value);
  return Number.isFinite(number) ? number : null;
}

function asLegs(value: unknown): Leg[] {
  const parsed = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  if (!Array.isArray(parsed)) return [];
  return parsed as Leg[];
}

function asBool(value: unknown): boolean | null {
  if (value == null) return null;
  return Boolean(value);
}

function mapTrade(row: TradeRow, mistakes: MistakeId[]): JournalTrade {
  const setup = (row.setup ?? null) as SetupId | null;
  return {
    id: row.id,
    key: row.round_trip_key,
    broker: row.broker as BrokerName,
    accountKey: row.account_key,
    accountType: row.account_type as AccountType,
    symbol: row.symbol,
    side: row.side as TradeSide,
    status: row.status === "open" ? "open" : "closed",
    quantity: asNumber(row.quantity),
    openQuantity: asNumber(row.open_quantity),
    averageEntry: asNumberOrNull(row.average_entry),
    averageExit: asNumberOrNull(row.average_exit),
    fees: asNumber(row.fees),
    netPnl: asNumberOrNull(row.net_pnl),
    plannedStop: asNumberOrNull(row.planned_stop),
    setup,
    mistakes,
    notes: row.notes ?? "",
    note: row.notes ?? "",
    tags: row.tags ?? "",
    executionCount: asNumberOrNull(row.execution_count),
    entryTimeKnown: row.entry_time_known == null ? true : Boolean(row.entry_time_known),
    openedAt: asIso(row.opened_at),
    closedAt: asIsoOrNull(row.closed_at),
    legs: asLegs(row.legs),
    sample: Boolean(row.sample),
    source: row.source === "manual" ? "manual" : "import",
  };
}

async function mistakeMap(ids: string[]): Promise<Map<string, MistakeId[]>> {
  const map = new Map<string, MistakeId[]>();
  if (ids.length === 0) return map;
  const placeholders = ids.map((_, index) => `$${index + 1}`).join(",");
  const rows = await sql<{ trade_id: string; tag: string }>(
    `select trade_id, tag from trade_mistakes where trade_id in (${placeholders})`,
    ids,
  );
  for (const row of rows) {
    const list = map.get(row.trade_id) ?? [];
    if (MISTAKE_OPTIONS.some((item) => item.id === row.tag)) list.push(row.tag as MistakeId);
    map.set(row.trade_id, list);
  }
  return map;
}

export async function listTrades(stage: DataStage): Promise<JournalTrade[]> {
  await ensureSeed(stage);
  const rows = await sql<TradeRow>("select * from trades where stage = $1 order by opened_at desc", [stage]);
  const mistakes = await mistakeMap(rows.map((row) => row.id));
  return rows.map((row) => mapTrade(row, mistakes.get(row.id) ?? []));
}

export async function getTrade(stage: DataStage, id: string): Promise<JournalTrade | null> {
  await ensureSeed(stage);
  const rows = await sql<TradeRow>("select * from trades where stage = $1 and id = $2", [stage, id]);
  if (rows.length === 0) return null;
  const mistakes = await mistakeMap([id]);
  return mapTrade(rows[0], mistakes.get(id) ?? []);
}

async function writeMistakes(tradeId: string, mistakes: MistakeId[]): Promise<void> {
  await sql("delete from trade_mistakes where trade_id = $1", [tradeId]);
  for (const tag of mistakes) {
    await sql("insert into trade_mistakes (trade_id, tag) values ($1, $2)", [tradeId, tag]);
  }
}

export async function createManual(stage: DataStage, draft: ManualDraft): Promise<string> {
  if (draft.averageEntry == null) throw new UserError("Enter the entry price.");
  await ensureSeed(stage);
  const id = crypto.randomUUID();
  const legs: Leg[] = [
    {
      externalId: `manual|${id}|entry`,
      side: draft.side === "long" ? "buy" : "sell",
      quantity: draft.quantity,
      price: draft.averageEntry,
      fee: 0,
      filledAt: draft.openedAt,
    },
  ];
  if (draft.averageExit != null && draft.closedAt) {
    legs.push({
      externalId: `manual|${id}|exit`,
      side: draft.side === "long" ? "sell" : "buy",
      quantity: draft.quantity,
      price: draft.averageExit,
      fee: draft.fees,
      filledAt: draft.closedAt,
    });
  }
  await sql(
    `insert into trades (
      id, stage, round_trip_key, broker, account_key, account_type, symbol, side, status,
      quantity, open_quantity, average_entry, average_exit, fees, net_pnl, planned_stop,
      setup, notes, opened_at, closed_at, legs, sample, source
    ) values (
      $1,$2,$3,'manual','',$4,$5,$6,$7,
      $8,$9,$10,$11,$12,$13,$14,
      $15,$16,$17,$18,$19::jsonb,false,'manual'
    )`,
    [
      id,
      stage,
      `manual:${id}`,
      draft.accountType,
      draft.symbol,
      draft.side,
      draft.status,
      draft.quantity,
      draft.status === "open" ? draft.quantity : 0,
      draft.averageEntry,
      draft.averageExit,
      draft.fees,
      draft.netPnl,
      draft.plannedStop,
      draft.setup,
      draft.notes,
      draft.openedAt,
      draft.closedAt,
      JSON.stringify(legs),
    ],
  );
  await writeMistakes(id, draft.mistakes);
  return id;
}

export async function updateManual(stage: DataStage, id: string, draft: ManualDraft): Promise<void> {
  const current = await getTrade(stage, id);
  if (!current) throw new UserError("That trade is not in the book.");
  const changed = executionChanged(current, draft);
  const legs = changed
    ? [
        {
          externalId: current.legs[0]?.externalId ?? `manual|${id}|entry`,
          side: draft.side === "long" ? "buy" : "sell",
          quantity: draft.quantity,
          price: draft.averageEntry,
          fee: 0,
          filledAt: draft.openedAt,
        },
        ...(draft.averageExit != null && draft.closedAt
          ? [
              {
                externalId: current.legs[1]?.externalId ?? `manual|${id}|exit`,
                side: draft.side === "long" ? "sell" : "buy",
                quantity: draft.quantity,
                price: draft.averageExit,
                fee: draft.fees,
                filledAt: draft.closedAt,
              },
            ]
          : []),
      ]
    : current.legs;
  await sql(
    `update trades set
      account_type = $3,
      symbol = $4,
      side = $5,
      status = $6,
      quantity = $7,
      open_quantity = $8,
      average_entry = $9,
      average_exit = $10,
      fees = $11,
      net_pnl = $12,
      planned_stop = $13,
      setup = $14,
      notes = $15,
      opened_at = $16,
      closed_at = $17,
      legs = $18::jsonb,
      source = $19,
      updated_at = now()
    where stage = $1 and id = $2`,
    [
      stage,
      id,
      draft.accountType,
      changed ? draft.symbol : current.symbol,
      changed ? draft.side : current.side,
      changed ? draft.status : current.status,
      changed ? draft.quantity : current.quantity,
      changed ? (draft.status === "open" ? draft.quantity : 0) : current.openQuantity,
      changed ? (draft.averageEntry ?? current.averageEntry) : current.averageEntry,
      changed ? draft.averageExit : current.averageExit,
      changed ? draft.fees : current.fees,
      draft.averageEntry == null ? current.netPnl : changed ? draft.netPnl : current.netPnl,
      draft.plannedStop,
      draft.setup,
      draft.notes,
      changed ? draft.openedAt : current.openedAt,
      changed ? draft.closedAt : current.closedAt,
      JSON.stringify(legs),
      changed ? "manual" : current.source,
    ],
  );
  await writeMistakes(id, draft.mistakes);
}

export async function deleteTrade(stage: DataStage, id: string): Promise<void> {
  await sql("delete from trades where stage = $1 and id = $2", [stage, id]);
}

function mapFill(row: {
  external_id: string;
  broker: string;
  account_key: string;
  account_type: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  fee: number;
  filled_at: unknown;
}): NormalizedFill {
  return {
    externalId: row.external_id,
    broker: row.broker as BrokerName,
    accountKey: row.account_key,
    accountType: row.account_type as AccountType,
    symbol: row.symbol,
    side: row.side === "sell" ? "sell" : "buy",
    quantity: asNumber(row.quantity),
    price: asNumber(row.price),
    fee: asNumber(row.fee),
    filledAt: asIso(row.filled_at),
  };
}

export async function previewImport(stage: DataStage, incoming: NormalizedFill[]) {
  await ensureSeed(stage);
  const symbols = [...new Set(incoming.map((fill) => fill.symbol))];
  const existingFills = symbols.length ? await fillsForSymbols(stage, symbols) : [];
  const existingTrades = symbols.length ? await tripsForSymbols(stage, symbols) : [];
  return planImport(existingFills, incoming, existingTrades);
}

async function fillsForSymbols(stage: DataStage, symbols: string[]): Promise<NormalizedFill[]> {
  const placeholders = symbols.map((_, index) => `$${index + 2}`).join(",");
  const rows = await sql<{
    external_id: string;
    broker: string;
    account_key: string;
    account_type: string;
    symbol: string;
    side: string;
    quantity: number;
    price: number;
    fee: number;
    filled_at: unknown;
  }>(`select * from fills where stage = $1 and symbol in (${placeholders})`, [stage, ...symbols]);
  return rows.map(mapFill);
}

async function tripsForSymbols(stage: DataStage, symbols: string[]): Promise<ExistingTrip[]> {
  const placeholders = symbols.map((_, index) => `$${index + 2}`).join(",");
  const rows = await sql<{ round_trip_key: string; source: string; legs: unknown }>(
    `select round_trip_key, source, legs from trades where stage = $1 and symbol in (${placeholders})`,
    [stage, ...symbols],
  );
  return rows.map((row) => ({
    key: row.round_trip_key,
    source: row.source === "manual" ? "manual" : "import",
    legs: asLegs(row.legs),
  }));
}

export async function commitImport(stage: DataStage, incoming: NormalizedFill[]) {
  const plan = await previewImport(stage, incoming);
  await sql("begin");
  try {
    for (const fill of plan.fresh) {
      await sql(
        `insert into fills (
          id, stage, external_id, broker, account_key, account_type, symbol, side,
          quantity, price, fee, filled_at, sample
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false)
        on conflict (stage, external_id) do nothing`,
        [
          crypto.randomUUID(),
          stage,
          fill.externalId,
          fill.broker,
          fill.accountKey,
          fill.accountType,
          fill.symbol,
          fill.side,
          fill.quantity,
          fill.price,
          fill.fee,
          fill.filledAt,
        ],
      );
    }
    for (const trip of plan.create) {
      const id = crypto.randomUUID();
      await sql(
        `insert into trades (
          id, stage, round_trip_key, broker, account_key, account_type, symbol, side, status,
          quantity, open_quantity, average_entry, average_exit, fees, net_pnl, planned_stop,
          setup, notes, opened_at, closed_at, legs, sample, source
        ) values (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,
          $10,$11,$12,$13,$14,$15,$16,
          $17,$18,$19,$20,$21::jsonb,false,'import'
        ) on conflict (stage, round_trip_key) do nothing`,
        [
          id,
          stage,
          trip.key,
          trip.broker,
          trip.accountKey,
          trip.accountType,
          trip.symbol,
          trip.side,
          trip.status,
          trip.quantity,
          trip.openQuantity,
          trip.averageEntry,
          trip.averageExit,
          trip.fees,
          trip.netPnl,
          null,
          trip.setup,
          trip.note,
          trip.openedAt,
          trip.closedAt,
          JSON.stringify(trip.legs),
        ],
      );
      const stored = await sql<{ id: string }>(
        "select id from trades where stage = $1 and round_trip_key = $2",
        [stage, trip.key],
      );
      if (stored[0]) await writeMistakes(stored[0].id, trip.mistakes);
    }
    for (const trip of plan.update) {
      await sql(
        `update trades set
          status = $3,
          quantity = $4,
          open_quantity = $5,
          average_entry = $6,
          average_exit = $7,
          fees = $8,
          net_pnl = $9,
          opened_at = $10,
          closed_at = $11,
          legs = $12::jsonb,
          updated_at = now()
        where stage = $1 and round_trip_key = $2 and source <> 'manual'`,
        [
          stage,
          trip.key,
          trip.status,
          trip.quantity,
          trip.openQuantity,
          trip.averageEntry,
          trip.averageExit,
          trip.fees,
          trip.netPnl,
          trip.openedAt,
          trip.closedAt,
          JSON.stringify(trip.legs),
        ],
      );
    }
    await sql("commit");
  } catch (error) {
    await sql("rollback");
    throw error;
  }
  return plan;
}

export async function listChecks(stage: DataStage): Promise<DailyCheck[]> {
  await ensureSeed(stage);
  const rows = await sql<{
    trading_day: string;
    stop_after_fill: boolean | null;
    no_chasing: boolean | null;
    waited_for_new_high: boolean | null;
    stopped_after_two: boolean | null;
    position_half_account: boolean | null;
    sample: boolean;
  }>("select * from daily_checks where stage = $1 order by trading_day desc", [stage]);
  return rows.map((row) => ({
    tradingDay: row.trading_day,
    stopAfterFill: asBool(row.stop_after_fill),
    noChasing: asBool(row.no_chasing),
    waitedForNewHigh: asBool(row.waited_for_new_high),
    stoppedAfterTwo: asBool(row.stopped_after_two),
    positionHalfAccount: asBool(row.position_half_account),
    sample: Boolean(row.sample),
  }));
}

export async function saveCheck(
  stage: DataStage,
  tradingDay: string,
  values: Record<RuleId, boolean>,
): Promise<void> {
  await ensureSeed(stage);
  await sql(
    `insert into daily_checks (
      stage, trading_day, stop_after_fill, no_chasing, waited_for_new_high,
      stopped_after_two, position_half_account, sample
    ) values ($1,$2,$3,$4,$5,$6,$7,false)
    on conflict (stage, trading_day) do update set
      stop_after_fill = excluded.stop_after_fill,
      no_chasing = excluded.no_chasing,
      waited_for_new_high = excluded.waited_for_new_high,
      stopped_after_two = excluded.stopped_after_two,
      position_half_account = excluded.position_half_account,
      sample = false,
      updated_at = now()`,
    [
      stage,
      tradingDay,
      values.stopAfterFill,
      values.noChasing,
      values.waitedForNewHigh,
      values.stoppedAfterTwo,
      values.positionHalfAccount,
    ],
  );
}

export async function listScorecards(stage: DataStage): Promise<Scorecard[]> {
  await ensureSeed(stage);
  const rows = await sql<{
    week_ending: string;
    discipline: number;
    risk_control: number;
    consistency: number;
    patience: number;
    coachability: number;
    skill: number;
    kind: string;
  }>("select * from scorecards where stage = $1 order by week_ending", [stage]);
  return rows.map((row) => ({
    weekEnding: row.week_ending,
    discipline: asNumber(row.discipline),
    riskControl: asNumber(row.risk_control),
    consistency: asNumber(row.consistency),
    patience: asNumber(row.patience),
    coachability: asNumber(row.coachability),
    skill: asNumber(row.skill),
    kind: row.kind === "baseline" || row.kind === "demo" ? row.kind : "user",
  }));
}

export async function saveScorecard(
  stage: DataStage,
  card: Omit<Scorecard, "kind"> & { kind?: Scorecard["kind"] },
): Promise<void> {
  await ensureSeed(stage);
  const existing = await sql<{ kind: string }>(
    "select kind from scorecards where stage = $1 and week_ending = $2",
    [stage, card.weekEnding],
  );
  const kind = existing[0]?.kind === "baseline" ? "baseline" : "user";
  await sql(
    `insert into scorecards (
      stage, week_ending, discipline, risk_control, consistency, patience, coachability, skill, kind
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    on conflict (stage, week_ending) do update set
      discipline = excluded.discipline,
      risk_control = excluded.risk_control,
      consistency = excluded.consistency,
      patience = excluded.patience,
      coachability = excluded.coachability,
      skill = excluded.skill,
      kind = excluded.kind,
      updated_at = now()`,
    [
      stage,
      card.weekEnding,
      card.discipline,
      card.riskControl,
      card.consistency,
      card.patience,
      card.coachability,
      card.skill,
      kind,
    ],
  );
}

export async function clearSample(stage: DataStage): Promise<void> {
  await ensureSeed(stage);
  await sql("begin");
  try {
    await sql("delete from trades where stage = $1 and sample = true", [stage]);
    await sql("delete from fills where stage = $1 and sample = true", [stage]);
    await sql("delete from daily_checks where stage = $1 and sample = true", [stage]);
    await sql("delete from scorecards where stage = $1 and kind = 'demo'", [stage]);
    await sql("commit");
  } catch (error) {
    await sql("rollback");
    throw error;
  }
}

export async function restoreSample(stage: DataStage): Promise<void> {
  await ensureSeed(stage);
  await insertSample(stage);
}

export async function screenshotIds(stage: DataStage): Promise<Map<string, string[]>> {
  const rows = await sql<{ id: string; trade_id: string }>(
    "select id, trade_id from screenshots where stage = $1 order by created_at",
    [stage],
  );
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.trade_id) ?? [];
    list.push(row.id);
    map.set(row.trade_id, list);
  }
  return map;
}

const MAX_IMAGE = 4_000_000;
const MAX_PER_TRADE = 4;
const MAX_TOTAL = 80;

export function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function addScreenshot(stage: DataStage, tradeId: string, bytes: Uint8Array): Promise<string> {
  const trade = await getTrade(stage, tradeId);
  if (!trade) throw new UserError("That trade is not in the book.");
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE) {
    throw new UserError("Use a screenshot under 4 MB.");
  }
  const contentType = sniffImage(bytes);
  if (!contentType) throw new UserError("Upload a JPEG, PNG, or WebP screenshot.");
  const counts = await sql<{ per_trade: number; total: number }>(
    `select
      (select count(*)::int from screenshots where stage = $1 and trade_id = $2) as per_trade,
      (select count(*)::int from screenshots where stage = $1) as total`,
    [stage, tradeId],
  );
  if ((counts[0]?.per_trade ?? 0) >= MAX_PER_TRADE) throw new UserError("This trade already has 4 screenshots.");
  if ((counts[0]?.total ?? 0) >= MAX_TOTAL) throw new UserError("The book already has 80 screenshots. Delete one first.");
  const id = crypto.randomUUID();
  await sql(
    `insert into screenshots (id, stage, trade_id, content_type, byte_size, bytes)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, stage, tradeId, contentType, bytes.byteLength, Buffer.from(bytes)],
  );
  return id;
}

export async function readScreenshot(
  stage: DataStage,
  id: string,
): Promise<{ contentType: string; bytes: Uint8Array } | null> {
  const rows = await sql<{ content_type: string; bytes: unknown }>(
    "select content_type, bytes from screenshots where stage = $1 and id = $2",
    [stage, id],
  );
  if (!rows[0]) return null;
  return { contentType: rows[0].content_type, bytes: toBytes(rows[0].bytes) };
}

function toBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (typeof value === "string") {
    if (value.startsWith("\\x")) return Buffer.from(value.slice(2), "hex");
    return Buffer.from(value, "base64");
  }
  throw new Error("Unreadable screenshot.");
}

export async function deleteScreenshot(stage: DataStage, id: string): Promise<void> {
  await sql("delete from screenshots where stage = $1 and id = $2", [stage, id]);
}

export function roundStop(value: number | null): number | null {
  return value == null ? null : roundPx(value);
}

function historyFiles(): { tradervue: string; fills: string } | null {
  try {
    const dir = path.join(process.cwd(), "data");
    return {
      tradervue: readFileSync(path.join(dir, "tradervue_trades.csv"), "utf8"),
      fills: readFileSync(path.join(dir, "fills.csv"), "utf8"),
    };
  } catch {
    return null;
  }
}

export async function importBundledHistory(stage: DataStage): Promise<{ imported: boolean }> {
  const files = historyFiles();
  if (!files) return { imported: false };
  const flag = await sql<{ value: string }>(
    "select value from app_meta where stage = $1 and key = 'history_imported'",
    [stage],
  );
  if (flag[0]?.value === HISTORY_VERSION) return { imported: false };
  const book = buildHistory(files.tradervue, files.fills);
  await sql("begin");
  try {
    for (const fill of book.fills) {
      await sql(
        `insert into fills (
          id, stage, external_id, broker, account_key, account_type, symbol, side,
          quantity, price, fee, filled_at, sample
        ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false)
        on conflict (stage, external_id) do nothing`,
        [
          crypto.randomUUID(),
          stage,
          fill.externalId,
          fill.broker,
          fill.accountKey,
          fill.accountType,
          fill.symbol,
          fill.side,
          fill.quantity,
          fill.price,
          fill.fee,
          fill.filledAt,
        ],
      );
    }
    for (const trade of book.trades) {
      await insertHistoryTrade(stage, trade);
    }
    await sql("delete from trades where stage = $1 and sample = true", [stage]);
    await sql("delete from daily_checks where stage = $1 and sample = true", [stage]);
    await sql("delete from scorecards where stage = $1 and kind = 'demo'", [stage]);
    await sql(
      `insert into app_meta (stage, key, value) values ($1, 'history_imported', $2)
       on conflict (stage, key) do update set value = excluded.value`,
      [stage, HISTORY_VERSION],
    );
    await sql("commit");
  } catch (error) {
    await sql("rollback");
    throw error;
  }
  return { imported: true };
}

async function insertHistoryTrade(stage: DataStage, trade: HistoryTrade): Promise<void> {
  await sql(
    `insert into trades (
      id, stage, round_trip_key, broker, account_key, account_type, symbol, side, status,
      quantity, open_quantity, average_entry, average_exit, fees, net_pnl, planned_stop,
      setup, notes, opened_at, closed_at, legs, sample, source, tags, execution_count, entry_time_known
    ) values (
      $1,$2,$3,$4,'',$5,$6,$7,$8,
      $9,$10,$11,$12,$13,$14,null,
      null,$15,$16,$17,$18::jsonb,false,'import',$19,$20,$21
    )
    on conflict (stage, round_trip_key) do update set
      account_type = excluded.account_type,
      symbol = excluded.symbol,
      side = excluded.side,
      status = excluded.status,
      quantity = excluded.quantity,
      open_quantity = excluded.open_quantity,
      average_entry = excluded.average_entry,
      average_exit = excluded.average_exit,
      fees = excluded.fees,
      net_pnl = excluded.net_pnl,
      notes = excluded.notes,
      opened_at = excluded.opened_at,
      closed_at = excluded.closed_at,
      legs = excluded.legs,
      tags = excluded.tags,
      execution_count = excluded.execution_count,
      entry_time_known = excluded.entry_time_known,
      updated_at = now()
    where trades.source <> 'manual'`,
    [
      crypto.randomUUID(),
      stage,
      trade.key,
      trade.broker,
      trade.accountType,
      trade.symbol,
      trade.side,
      trade.status,
      trade.quantity,
      trade.openQuantity,
      trade.averageEntry,
      trade.averageExit,
      trade.fees,
      trade.netPnl,
      trade.notes,
      trade.openedAt,
      trade.closedAt,
      JSON.stringify(trade.legs),
      trade.tags,
      trade.executionCount,
      trade.entryTimeKnown,
    ],
  );
}
