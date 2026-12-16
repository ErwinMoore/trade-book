import assert from "node:assert/strict";
import test from "node:test";
import { sampleTrades } from "../src/lib/demo.ts";
import { resultMultiple, riskPhrase } from "../src/lib/money.ts";
import { buildStats } from "../src/lib/stats.ts";
import { nyToUtc, parseBrokerTimestamp, sessionOf, weekEndingFriday } from "../src/lib/time.ts";
import { sampleChecks } from "../src/lib/demo.ts";
import type { JournalTrade } from "../src/lib/types.ts";

test("New York wall time converts with daylight saving", () => {
  assert.equal(nyToUtc(2026, 12, 8, 9, 30, 0).toISOString(), "2026-12-08T14:30:00.000Z");
  assert.equal(nyToUtc(2026, 7, 8, 9, 30, 0).toISOString(), "2026-07-08T13:30:00.000Z");
  assert.equal(parseBrokerTimestamp("12/08/2026 09:30:00 EDT"), "2026-12-08T13:30:00.000Z");
  assert.equal(parseBrokerTimestamp("Dec 8, 2026 09:30:00 ET"), "2026-12-08T14:30:00.000Z");
  assert.equal(parseBrokerTimestamp("Jul 8, 2026 09:30:00 ET"), "2026-07-08T13:30:00.000Z");
});

test("session buckets use New York clock times", () => {
  const at = (hour: number, minute: number) => sessionOf(nyToUtc(2026, 12, 8, hour, minute, 0));
  assert.equal(at(3, 59), "later");
  assert.equal(at(4, 0), "premarket");
  assert.equal(at(9, 29), "premarket");
  assert.equal(at(9, 30), "open");
  assert.equal(at(9, 59), "open");
  assert.equal(at(10, 0), "later");
});

test("scorecard weeks are named by Friday", () => {
  assert.equal(weekEndingFriday("2026-12-11"), "2026-12-11");
  assert.equal(weekEndingFriday("2026-12-14"), "2026-12-18");
  assert.equal(weekEndingFriday("2026-12-12"), "2026-12-11");
  assert.equal(weekEndingFriday("2026-12-13"), "2026-12-11");
});

test("results are written as multiples of risk, never as R", () => {
  const soun = sampleTrades().find((trade) => trade.id === "sample-soun-1208");
  assert.ok(soun);
  const multiple = resultMultiple(soun.netPnl, soun.averageEntry, soun.plannedStop, soun.quantity);
  assert.equal(riskPhrase(multiple), "2.3x your risk");
  const loss = sampleTrades().find((trade) => trade.id === "sample-bbai-1208");
  assert.ok(loss);
  assert.equal(
    riskPhrase(resultMultiple(loss.netPnl, loss.averageEntry, loss.plannedStop, loss.quantity)),
    "lost 1.9x your risk",
  );
  assert.equal(riskPhrase(2), "2x your risk");
  assert.doesNotMatch(riskPhrase(2) ?? "", /\bR\b/);
});

test("sample book stats and rule days", () => {
  const trades: JournalTrade[] = sampleTrades().map((trade) => ({
    ...trade,
    key: trade.id,
    broker: "manual",
    accountKey: "",
    note: trade.notes,
    source: "import",
  }));
  const stats = buildStats(trades, sampleChecks(), {
    account: "all",
    from: "",
    to: "",
    setup: "",
    symbol: "",
    mistake: "",
    sample: "all",
  });
  assert.equal(stats.summary.closed, 9);
  assert.equal(stats.summary.open, 1);
  assert.equal(stats.summary.wins, 5);
  assert.equal(stats.summary.losses, 4);
  assert.equal(stats.summary.netPnl, -115.7);
  assert.equal(stats.rules.pnlWhenAllKept, -31);
  assert.equal(stats.rules.pnlWhenAnyMissed, -210.7);
  assert.equal(stats.rules.pnlWhenNotLogged, 126);
  assert.equal(stats.rules.perfectDays, 1);
  const chased = stats.byMistake.find((row) => row.id === "chased");
  assert.equal(chased?.pnl, -280);
  const premarket = stats.bySession.find((row) => row.id === "premarket");
  assert.ok((premarket?.pnl ?? 0) > 0);
});
