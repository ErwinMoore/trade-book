import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ParseError, parseBrokerCsv } from "../src/lib/csv.ts";
import { groupRoundTrips } from "../src/lib/grouping.ts";

function file(name: string): string {
  return readFileSync(`public/samples/${name}`, "utf8");
}

test("Webull order history groups fills and skips cancels and options", () => {
  const parsed = parseBrokerCsv(file("webull-orders.csv"), { broker: "webull", accountType: "paper" });
  assert.equal(parsed.fills.length, 6);
  assert.equal(parsed.skipped.length, 2);
  assert.ok(parsed.warnings.some((warning) => /no fee/i.test(warning)));
  const trips = groupRoundTrips(parsed.fills);
  assert.equal(trips.length, 3);
  const soun = trips.find((trip) => trip.symbol === "SOUN");
  assert.ok(soun);
  assert.equal(soun.status, "closed");
  assert.equal(soun.side, "long");
  assert.equal(soun.quantity, 300);
  assert.equal(soun.averageEntry, 4.12);
  assert.equal(soun.averageExit, 4.58);
  assert.equal(soun.netPnl, 138);
  assert.equal(soun.fees, 0);
  assert.equal(soun.accountType, "paper");
  const ionq = trips.find((trip) => trip.symbol === "IONQ");
  assert.equal(ionq?.netPnl, 17.5);
  assert.equal(ionq?.quantity, 50);
  const rgti = trips.find((trip) => trip.symbol === "RGTI");
  assert.equal(rgti?.status, "open");
  assert.equal(rgti?.netPnl, null);
});

test("moomoo continuation rows and fees become one round trip", () => {
  const parsed = parseBrokerCsv(file("moomoo-history.csv"), { broker: "moomoo", accountType: "real" });
  assert.equal(parsed.fills.length, 3);
  assert.equal(parsed.skipped.length, 1);
  const [trip] = groupRoundTrips(parsed.fills);
  assert.equal(trip.symbol, "ACHR");
  assert.equal(trip.quantity, 150);
  assert.equal(trip.averageEntry, 8.42);
  assert.equal(trip.averageExit, 8.95);
  assert.equal(trip.fees, 0.85);
  assert.equal(trip.netPnl, 78.65);
  assert.equal(trip.accountType, "real");
});

test("Lightspeed blotter reads long and short stock and skips options", () => {
  const parsed = parseBrokerCsv(file("lightspeed-blotter.csv"), { broker: "lightspeed", accountType: "real" });
  assert.equal(parsed.skipped.length, 1);
  const trips = groupRoundTrips(parsed.fills);
  assert.equal(trips.length, 2);
  const qubt = trips.find((trip) => trip.symbol === "QUBT");
  assert.equal(qubt?.side, "long");
  assert.equal(qubt?.netPnl, 61.95);
  assert.equal(qubt?.fees, 2.05);
  assert.equal(qubt?.accountKey, "48291033");
  const rgti = trips.find((trip) => trip.symbol === "RGTI");
  assert.equal(rgti?.side, "short");
  assert.equal(rgti?.netPnl, -77.05);
  assert.equal(rgti?.fees, 2.05);
});

test("Tradervue trade export becomes round trips with notes", () => {
  const parsed = parseBrokerCsv(file("tradervue-trades.csv"), { broker: "tradervue", accountType: "real" });
  const trips = groupRoundTrips(parsed.fills);
  assert.equal(trips.length, 2);
  const soun = trips.find((trip) => trip.symbol === "SOUN");
  assert.equal(soun?.netPnl, 44);
  assert.match(soun?.note ?? "", /first candle/i);
  assert.match(soun?.note ?? "", /opening drive/);
  const bbai = trips.find((trip) => trip.symbol === "BBAI");
  assert.equal(bbai?.side, "short");
  assert.equal(bbai?.netPnl, 118.5);
  assert.equal(bbai?.fees, 1.5);
});

test("generic CSV uses the column mapping", () => {
  const parsed = parseBrokerCsv(file("generic-fills.csv"), {
    broker: "generic",
    accountType: "paper",
    mappingConfirmed: true,
  });
  assert.equal(parsed.needsMapping, false);
  const [trip] = groupRoundTrips(parsed.fills);
  assert.equal(trip.symbol, "MULN");
  assert.equal(trip.netPnl, 69);
  assert.equal(trip.fees, 1);
  assert.equal(trip.quantity, 1000);
});

test("generic CSV asks for a mapping before it is confirmed", () => {
  const parsed = parseBrokerCsv(file("generic-fills.csv"), { broker: "generic", accountType: "paper" });
  assert.equal(parsed.needsMapping, true);
  assert.equal(parsed.suggested.symbol, "Ticker");
  assert.equal(parsed.suggested.quantity, "Shares");
});

test("the wrong broker is refused instead of misread", () => {
  assert.throws(
    () => parseBrokerCsv(file("webull-orders.csv"), { broker: "moomoo", accountType: "paper" }),
    ParseError,
  );
});

test("a second copy of the same Webull file is all duplicates", () => {
  const parsed = parseBrokerCsv(file("webull-orders.csv"), { broker: "webull-paper", accountType: "paper" });
  const again = parseBrokerCsv(file("webull-orders.csv") + file("webull-orders.csv").split("\n").slice(1).join("\n"), {
    broker: "webull",
    accountType: "paper",
  });
  assert.ok(again.skipped.some((row) => /duplicate fill/i.test(row.reason)));
  assert.equal(again.fills.length, parsed.fills.length);
});
