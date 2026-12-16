import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { accountTypeFromTags, buildHistory, parseTradervueSummaries, parseWebullFills } from "../src/lib/history.ts";

// Synthetic fixtures. They are not a real account's history.
const tradervue = readFileSync("tests/fixtures/tradervue-summary.csv", "utf8");
const fills = readFileSync("tests/fixtures/webull-fills.csv", "utf8");

const sum = (rows: { netPnl: number | null }[]) =>
  Math.round(rows.reduce((total, trade) => total + (trade.netPnl ?? 0), 0) * 100) / 100;

test("account tags and the Nov 18 2026 cutoff", () => {
  assert.equal(accountTypeFromTags("real money", "2024-01-05"), "real");
  assert.equal(accountTypeFromTags("sim", "2026-12-01"), "paper");
  assert.equal(accountTypeFromTags("Simulated", "2026-01-01"), "paper");
  assert.equal(accountTypeFromTags("", "2026-11-17"), "paper");
  assert.equal(accountTypeFromTags("", "2026-11-18"), "real");
});

test("the same summary file produces the same keys, and identical rows stay distinct", () => {
  const first = parseTradervueSummaries(tradervue).map((trade) => trade.key);
  const second = parseTradervueSummaries(tradervue).map((trade) => trade.key);
  assert.equal(first.length, 5);
  assert.deepEqual(first, second);
  assert.equal(new Set(first).size, 5);
});

test("Webull fills are deduped by order id", () => {
  assert.equal(parseWebullFills(fills).length, 7);
});

test("Webull fills attach to the matching Tradervue rows", () => {
  const book = buildHistory(tradervue, fills);
  assert.equal(book.fills.length, 7);
  assert.equal(book.matched, 2);
  assert.equal(book.unmatched, 1);
  // 5 summary rows plus 1 Webull round trip that matched no summary.
  assert.equal(book.trades.length, 6);
  const abcd = book.trades.filter((trade) => trade.symbol === "ABCD");
  assert.equal(abcd.length, 2);
  assert.equal(abcd.filter((trade) => trade.averageEntry != null).length, 1);
  const efgh = book.trades.find((trade) => trade.symbol === "EFGH");
  assert.ok(efgh && efgh.entryTimeKnown && efgh.legs.length === 3);
  assert.equal(efgh?.accountType, "real");
  const wxyz = book.trades.filter((trade) => trade.symbol === "WXYZ" && trade.key.startsWith("webull|"));
  assert.equal(wxyz.length, 1);
  assert.equal(sum(wxyz), -2);
  const mnop = book.trades.find((trade) => trade.symbol === "MNOP");
  assert.equal(mnop?.accountType, "paper");
  const open = book.trades.filter((trade) => trade.status === "open");
  assert.equal(open.length, 1);
  assert.equal(open[0].symbol, "IJKL");
});
