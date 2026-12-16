import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseBrokerCsv } from "../src/lib/csv.ts";
import { fillExternalId } from "../src/lib/grouping.ts";
import { commitImport, listScorecards, listTrades } from "../src/lib/repository.ts";
import type { NormalizedFill } from "../src/lib/types.ts";

test("preview book keeps the baseline and does not double-import Webull", async () => {
  const cards = await listScorecards("preview");
  const baseline = cards.find((card) => card.weekEnding === "2026-12-11");
  assert.equal(baseline?.kind, "baseline");
  assert.equal(baseline?.discipline, 4);
  assert.equal(baseline?.riskControl, 3);
  assert.equal(baseline?.consistency, 3);
  assert.equal(baseline?.patience, 3);
  assert.equal(baseline?.coachability, 8);
  assert.equal(baseline?.skill, 4);
  const text = readFileSync("public/samples/webull-orders.csv", "utf8");
  const parsed = parseBrokerCsv(text, { broker: "webull", accountType: "paper" });
  await commitImport("preview", parsed.fills);
  const again = await commitImport("preview", parsed.fills);
  assert.equal(again.create.length, 0);
  assert.equal(again.duplicates, parsed.fills.length);
  const ionq = (await listTrades("preview")).filter((trade) => trade.symbol === "IONQ" && !trade.sample);
  assert.equal(ionq.length, 1);
  assert.equal(ionq[0].netPnl, 17.5);
});

test("a later fill closes an open imported trade", async () => {
  const symbol = `Z${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const buy: NormalizedFill = {
    externalId: "",
    broker: "webull",
    accountKey: "",
    accountType: "paper",
    symbol,
    side: "buy",
    quantity: 10,
    price: 5,
    fee: 0,
    filledAt: "2026-03-02T14:31:00.000Z",
  };
  buy.externalId = fillExternalId(buy);
  const opened = await commitImport("preview", [buy]);
  assert.equal(opened.create.length, 1);
  assert.equal(opened.create[0].status, "open");
  const sell: NormalizedFill = { ...buy, side: "sell", price: 6, filledAt: "2026-03-02T15:00:00.000Z", externalId: "" };
  sell.externalId = fillExternalId(sell);
  const closed = await commitImport("preview", [sell]);
  assert.equal(closed.update.length, 1);
  assert.equal(closed.update[0].status, "closed");
  assert.equal(closed.update[0].netPnl, 10);
});
