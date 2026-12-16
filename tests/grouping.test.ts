import assert from "node:assert/strict";
import test from "node:test";
import { fillExternalId, groupRoundTrips, planImport } from "../src/lib/grouping.ts";
import type { NormalizedFill } from "../src/lib/types.ts";

function fill(partial: Partial<NormalizedFill> & Pick<NormalizedFill, "symbol" | "side" | "quantity" | "price" | "filledAt">): NormalizedFill {
  const draft = {
    broker: partial.broker ?? "webull",
    accountKey: partial.accountKey ?? "",
    accountType: partial.accountType ?? "paper",
    symbol: partial.symbol,
    side: partial.side,
    quantity: partial.quantity,
    price: partial.price,
    fee: partial.fee ?? 0,
    filledAt: partial.filledAt,
  };
  return {
    ...draft,
    externalId: partial.externalId ?? fillExternalId(draft),
    note: partial.note,
    setup: partial.setup,
    mistakes: partial.mistakes,
  };
}

test("a buy and a sell on the same symbol are one long trade", () => {
  const [trip] = groupRoundTrips([
    fill({ symbol: "SOUN", side: "buy", quantity: 100, price: 4, filledAt: "2026-12-08T14:31:00.000Z" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 100, price: 5, filledAt: "2026-12-08T14:40:00.000Z", fee: 1 }),
  ]);
  assert.equal(trip.side, "long");
  assert.equal(trip.status, "closed");
  assert.equal(trip.quantity, 100);
  assert.equal(trip.netPnl, 99);
  assert.equal(trip.fees, 1);
});

test("scale-in buys stay one trade until flat", () => {
  const [trip] = groupRoundTrips([
    fill({ symbol: "SOUN", side: "buy", quantity: 200, price: 4.1, filledAt: "2026-12-08T14:31:00.000Z" }),
    fill({ symbol: "SOUN", side: "buy", quantity: 100, price: 4.16, filledAt: "2026-12-08T14:34:00.000Z" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 300, price: 4.58, filledAt: "2026-12-08T14:47:00.000Z" }),
  ]);
  assert.equal(trip.quantity, 300);
  assert.equal(trip.averageEntry, 4.12);
  assert.equal(trip.averageExit, 4.58);
  assert.equal(trip.netPnl, 138);
  assert.equal(trip.legs.length, 3);
});

test("scale-out sells stay one trade", () => {
  const [trip] = groupRoundTrips([
    fill({ symbol: "ACHR", side: "buy", quantity: 300, price: 5, filledAt: "2026-12-08T14:31:00.000Z" }),
    fill({ symbol: "ACHR", side: "sell", quantity: 100, price: 6, filledAt: "2026-12-08T14:40:00.000Z" }),
    fill({ symbol: "ACHR", side: "sell", quantity: 200, price: 7, filledAt: "2026-12-08T14:50:00.000Z" }),
  ]);
  assert.equal(trip.status, "closed");
  assert.equal(trip.quantity, 300);
  assert.equal(trip.averageExit, 6.6667);
  assert.equal(trip.netPnl, 500);
});

test("a short round trip uses the short price as the entry", () => {
  const [trip] = groupRoundTrips([
    fill({ symbol: "NVTS", side: "sell", quantity: 400, price: 2.8, filledAt: "2026-12-10T14:48:00.000Z" }),
    fill({ symbol: "NVTS", side: "buy", quantity: 400, price: 3.1, filledAt: "2026-12-10T14:55:00.000Z" }),
  ]);
  assert.equal(trip.side, "short");
  assert.equal(trip.averageEntry, 2.8);
  assert.equal(trip.averageExit, 3.1);
  assert.equal(trip.netPnl, -120);
});

test("a fill that crosses flat splits into two trades", () => {
  const trips = groupRoundTrips([
    fill({ symbol: "BBAI", side: "buy", quantity: 100, price: 10, filledAt: "2026-12-08T14:31:00.000Z" }),
    fill({ symbol: "BBAI", side: "sell", quantity: 150, price: 11, filledAt: "2026-12-08T14:40:00.000Z" }),
  ]);
  assert.equal(trips.length, 2);
  assert.equal(trips[0].status, "closed");
  assert.equal(trips[0].side, "long");
  assert.equal(trips[0].quantity, 100);
  assert.equal(trips[0].netPnl, 100);
  assert.equal(trips[1].status, "open");
  assert.equal(trips[1].side, "short");
  assert.equal(trips[1].openQuantity, 50);
  assert.equal(trips[1].netPnl, null);
  assert.ok(trips[1].key.endsWith("#reverse"));
});

test("symbols, accounts, and paper versus real stay separate", () => {
  const trips = groupRoundTrips([
    fill({ symbol: "SOUN", side: "buy", quantity: 10, price: 4, filledAt: "2026-12-08T14:31:00.000Z", accountType: "paper" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 10, price: 4.2, filledAt: "2026-12-08T14:36:00.000Z", accountType: "paper" }),
    fill({ symbol: "BBAI", side: "buy", quantity: 10, price: 3, filledAt: "2026-12-08T14:32:00.000Z", accountType: "paper" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 10, price: 5, filledAt: "2026-12-08T14:40:00.000Z", accountType: "real" }),
    fill({ symbol: "SOUN", side: "buy", quantity: 10, price: 4, filledAt: "2026-12-08T15:00:00.000Z", accountType: "paper" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 10, price: 4.5, filledAt: "2026-12-08T15:10:00.000Z", accountType: "paper" }),
  ]);
  const paper = trips.filter((trip) => trip.symbol === "SOUN" && trip.accountType === "paper");
  assert.equal(paper.length, 2);
  assert.equal(paper[0].status, "closed");
  assert.equal(paper[0].netPnl, 2);
  assert.equal(paper[1].status, "closed");
  assert.equal(paper[1].netPnl, 5);
  assert.equal(trips.filter((trip) => trip.accountType === "real").length, 1);
  assert.equal(trips.filter((trip) => trip.symbol === "BBAI").length, 1);
});

test("importing the same fills twice does not create another trade", () => {
  const incoming = [
    fill({ symbol: "SOUN", side: "buy", quantity: 100, price: 4, filledAt: "2026-12-08T14:31:00.000Z" }),
    fill({ symbol: "SOUN", side: "sell", quantity: 100, price: 5, filledAt: "2026-12-08T14:40:00.000Z" }),
  ];
  const first = planImport([], incoming, []);
  assert.equal(first.create.length, 1);
  assert.equal(first.duplicates, 0);
  const second = planImport(incoming, incoming, [{ key: first.create[0].key, source: "import", legs: first.create[0].legs }]);
  assert.equal(second.duplicates, 2);
  assert.equal(second.create.length, 0);
  assert.equal(second.update.length, 0);
});

test("a later sell closes the open trade from an earlier import", () => {
  const buy = fill({ symbol: "RGTI", side: "buy", quantity: 100, price: 6.4, filledAt: "2026-12-01T16:02:01.000Z" });
  const opened = planImport([], [buy], []);
  const sell = fill({ symbol: "RGTI", side: "sell", quantity: 100, price: 6.8, filledAt: "2026-12-01T16:20:00.000Z" });
  const closed = planImport([buy], [sell], [{ key: opened.create[0].key, source: "import", legs: opened.create[0].legs }]);
  assert.equal(closed.update.length, 1);
  assert.equal(closed.update[0].status, "closed");
  assert.equal(closed.update[0].netPnl, 40);
  assert.equal(closed.create.length, 0);
});
