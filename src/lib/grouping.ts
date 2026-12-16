import { roundMoney, roundPx } from "./money";
import type { FillSide, Leg, MistakeId, NormalizedFill, RoundTrip, SetupId, TradeSide } from "./types";

const EPS = 1e-8;

export function positionKey(fill: Pick<NormalizedFill, "broker" | "accountKey" | "accountType" | "symbol">): string {
  return [fill.broker, fill.accountKey, fill.accountType, fill.symbol].join("|");
}

export function fillExternalId(fill: {
  broker: string;
  accountKey: string;
  symbol: string;
  side: string;
  quantity: number;
  price: number;
  filledAt: string;
  orderId?: string;
}): string {
  const qty = String(Math.round(fill.quantity * 1e6) / 1e6);
  const price = String(Math.round(fill.price * 1e6) / 1e6);
  const when = fill.filledAt.slice(0, 19);
  const order = fill.orderId?.trim() ? `|id:${fill.orderId.trim()}` : "";
  return `${fill.broker}|${fill.accountKey}|${fill.symbol}|${fill.side}|${qty}|${price}|${when}${order}`;
}

type Piece = {
  externalId: string;
  side: FillSide;
  quantity: number;
  price: number;
  fee: number;
  filledAt: string;
  remainder: boolean;
  note?: string;
  setup?: SetupId | null;
  mistakes?: MistakeId[];
};

function roundQty(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

function weighted(parts: Array<{ quantity: number; price: number }>): number {
  const qty = parts.reduce((sum, part) => sum + part.quantity, 0);
  const notional = parts.reduce((sum, part) => sum + part.quantity * part.price, 0);
  return roundPx(notional / qty);
}

function toTrip(bucket: Piece[], closed: boolean, openQuantity: number, sample: NormalizedFill): RoundTrip {
  const first = bucket[0];
  const side: TradeSide = first.side === "buy" ? "long" : "short";
  const entries = bucket.filter((part) => (side === "long" ? part.side === "buy" : part.side === "sell"));
  const exits = bucket.filter((part) => (side === "long" ? part.side === "sell" : part.side === "buy"));
  const buyNotional = bucket
    .filter((part) => part.side === "buy")
    .reduce((sum, part) => sum + part.quantity * part.price, 0);
  const sellNotional = bucket
    .filter((part) => part.side === "sell")
    .reduce((sum, part) => sum + part.quantity * part.price, 0);
  const fees = roundMoney(bucket.reduce((sum, part) => sum + part.fee, 0));
  const notes: string[] = [];
  const mistakes: MistakeId[] = [];
  let setup: SetupId | null = null;
  for (const part of bucket) {
    if (part.note && !notes.includes(part.note)) notes.push(part.note);
    if (part.setup && !setup) setup = part.setup;
    for (const tag of part.mistakes ?? []) {
      if (!mistakes.includes(tag)) mistakes.push(tag);
    }
  }
  return {
    key: first.remainder ? `${first.externalId}#reverse` : first.externalId,
    broker: sample.broker,
    accountKey: sample.accountKey,
    accountType: sample.accountType,
    symbol: sample.symbol,
    side,
    status: closed ? "closed" : "open",
    quantity: roundQty(entries.reduce((sum, part) => sum + part.quantity, 0)),
    openQuantity: closed ? 0 : roundQty(openQuantity),
    averageEntry: weighted(entries),
    averageExit: exits.length > 0 ? weighted(exits) : null,
    fees,
    netPnl: closed ? roundMoney(sellNotional - buyNotional - fees) : null,
    openedAt: bucket[0].filledAt,
    closedAt: closed ? bucket[bucket.length - 1].filledAt : null,
    legs: bucket.map((part) => ({
      externalId: part.externalId,
      side: part.side,
      quantity: roundQty(part.quantity),
      price: roundPx(part.price),
      fee: roundMoney(part.fee),
      filledAt: part.filledAt,
    })),
    note: notes.join("\n"),
    setup,
    mistakes,
  };
}

function walk(fills: NormalizedFill[]): RoundTrip[] {
  const ordered = [...fills].sort(
    (a, b) => a.filledAt.localeCompare(b.filledAt) || a.externalId.localeCompare(b.externalId),
  );
  let position = 0;
  let bucket: Piece[] = [];
  let nextIsRemainder = false;
  const trips: RoundTrip[] = [];

  const closeOut = () => {
    if (bucket.length === 0) return;
    trips.push(toTrip(bucket, true, 0, ordered[0]));
    bucket = [];
  };

  for (const fill of ordered) {
    let qtyLeft = fill.quantity;
    let feeLeft = fill.fee;
    const dir = fill.side === "buy" ? 1 : -1;
    let guard = 0;
    while (qtyLeft > EPS && guard++ < 8) {
      const flat = Math.abs(position) <= EPS;
      const adding = !flat && Math.sign(position) === dir;
      if (flat || adding) {
        position += dir * qtyLeft;
        bucket.push({
          externalId: fill.externalId,
          side: fill.side,
          quantity: qtyLeft,
          price: fill.price,
          fee: feeLeft,
          filledAt: fill.filledAt,
          remainder: nextIsRemainder,
          note: fill.note,
          setup: fill.setup,
          mistakes: fill.mistakes,
        });
        nextIsRemainder = false;
        qtyLeft = 0;
        feeLeft = 0;
        continue;
      }
      const closeQty = Math.min(qtyLeft, Math.abs(position));
      const sliceFee = qtyLeft - closeQty <= EPS ? feeLeft : roundMoney(feeLeft * (closeQty / qtyLeft));
      position += dir * closeQty;
      const nowFlat = Math.abs(position) <= EPS;
      if (nowFlat) position = 0;
      bucket.push({
        externalId: fill.externalId,
        side: fill.side,
        quantity: closeQty,
        price: fill.price,
        fee: sliceFee,
        filledAt: fill.filledAt,
        remainder: false,
        note: fill.note,
        setup: fill.setup,
        mistakes: fill.mistakes,
      });
      feeLeft = roundMoney(feeLeft - sliceFee);
      qtyLeft = roundQty(qtyLeft - closeQty);
      if (nowFlat) {
        closeOut();
        nextIsRemainder = qtyLeft > EPS;
      }
    }
  }
  if (bucket.length > 0) trips.push(toTrip(bucket, false, Math.abs(position), ordered[0]));
  return trips;
}

/** Group fills on one symbol until the position is flat. A fill that crosses flat is split. */
export function groupRoundTrips(fills: NormalizedFill[]): RoundTrip[] {
  const groups = new Map<string, NormalizedFill[]>();
  for (const fill of fills) {
    const key = positionKey(fill);
    const list = groups.get(key);
    if (list) list.push(fill);
    else groups.set(key, [fill]);
  }
  const trips: RoundTrip[] = [];
  for (const list of groups.values()) trips.push(...walk(list));
  trips.sort((a, b) => a.openedAt.localeCompare(b.openedAt) || a.symbol.localeCompare(b.symbol) || a.key.localeCompare(b.key));
  return trips;
}

export function sameLegs(left: Leg[], right: Leg[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    const a = left[i];
    const b = right[i];
    if (a.externalId !== b.externalId || a.side !== b.side) return false;
    if (Math.abs(a.quantity - b.quantity) > 1e-6) return false;
    if (Math.abs(a.price - b.price) > 1e-6) return false;
    if (Math.abs(a.fee - b.fee) > 0.001) return false;
    if (a.filledAt.slice(0, 19) !== b.filledAt.slice(0, 19)) return false;
  }
  return true;
}

export type ExistingTrip = { key: string; source: "import" | "manual"; legs: Leg[] };

export function planImport(existingFills: NormalizedFill[], incoming: NormalizedFill[], existingTrades: ExistingTrip[]) {
  const known = new Set(existingFills.map((fill) => fill.externalId));
  const seen = new Set<string>();
  const fresh: NormalizedFill[] = [];
  let duplicates = 0;
  for (const fill of incoming) {
    if (known.has(fill.externalId) || seen.has(fill.externalId)) {
      duplicates += 1;
      continue;
    }
    seen.add(fill.externalId);
    fresh.push(fill);
  }
  const keys = new Set(fresh.map(positionKey));
  const related = existingFills.filter((fill) => keys.has(positionKey(fill)));
  const trips = groupRoundTrips([...related, ...fresh]);
  const byKey = new Map(existingTrades.map((trade) => [trade.key, trade]));
  const freshIds = new Set(fresh.map((fill) => fill.externalId));
  const create: RoundTrip[] = [];
  const update: RoundTrip[] = [];
  for (const trip of trips) {
    const prev = byKey.get(trip.key);
    const touchesFresh = trip.legs.some((leg) => freshIds.has(leg.externalId));
    if (!prev) {
      if (touchesFresh) create.push(trip);
      continue;
    }
    if (prev.source === "manual" || !touchesFresh) continue;
    if (!sameLegs(prev.legs, trip.legs)) update.push(trip);
  }
  return { fresh, duplicates, create, update };
}
