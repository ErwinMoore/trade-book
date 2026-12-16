import { dataStage, guardWrite, json, redirectTo } from "../../../lib/auth";
import { parseBrokerCsv, type ColumnMapping } from "../../../lib/csv";
import { commitImport, previewImport } from "../../../lib/repository";
import { respond, wantsJson } from "../../../lib/respond";
import { nyStamp } from "../../../lib/time";
import type { AccountType, BrokerName, RoundTrip } from "../../../lib/types";
import { UserError } from "../../../lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BROKERS = new Set(["webull", "webull-paper", "moomoo", "lightspeed", "tradervue", "generic"]);

function mappingFrom(form: FormData): ColumnMapping {
  const value = (name: string) => {
    const raw = form.get(name);
    return typeof raw === "string" ? raw : "";
  };
  return {
    symbol: value("mapping_symbol"),
    side: value("mapping_side"),
    quantity: value("mapping_quantity"),
    price: value("mapping_price"),
    datetime: value("mapping_datetime"),
    date: value("mapping_date"),
    time: value("mapping_time"),
    fee: value("mapping_fee"),
    orderId: value("mapping_orderId"),
  };
}

function summarize(trip: RoundTrip) {
  return {
    symbol: trip.symbol,
    side: trip.side,
    status: trip.status,
    quantity: trip.quantity,
    openQuantity: trip.openQuantity,
    averageEntry: trip.averageEntry,
    averageExit: trip.averageExit,
    fees: trip.fees,
    netPnl: trip.netPnl,
    openedAtNewYork: nyStamp(new Date(trip.openedAt)),
    closedAtNewYork: trip.closedAt ? nyStamp(new Date(trip.closedAt)) : null,
  };
}

export async function POST(request: Request) {
  const form = await request.formData();
  const jsonMode = wantsJson(request, form);
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, "/import", jsonMode, async () => {
    const broker = String(form.get("broker") ?? "");
    if (!BROKERS.has(broker)) throw new UserError("Choose a broker format.");
    const accountType: AccountType = form.get("accountType") === "real" ? "real" : "paper";
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Choose a CSV file.");
    const text = await file.text();
    const parsed = parseBrokerCsv(text, {
      broker: broker as BrokerName | "webull-paper",
      accountType,
      mapping: mappingFrom(form),
      mappingConfirmed: form.get("mappingConfirmed") === "1",
    });
    if (parsed.needsMapping) {
      if (!jsonMode) throw new UserError("Map the columns, then preview again.");
      return json({
        needsMapping: true,
        headers: parsed.headers,
        suggested: parsed.suggested,
        format: parsed.format,
      });
    }
    const plan = await previewImport(dataStage(identity), parsed.fills);
    if (form.get("commit") === "1") {
      if (parsed.fills.length === 0) throw new UserError("Nothing in that file could be imported.");
      await commitImport(dataStage(identity), parsed.fills);
      const target = `/trades?imported=${plan.create.length}&updated=${plan.update.length}&duplicates=${plan.duplicates}`;
      if (jsonMode) return json({ redirect: target, created: plan.create.length, updated: plan.update.length, duplicates: plan.duplicates });
      return redirectTo(request, target);
    }
    return json({
      needsMapping: false,
      skipped: parsed.skipped.slice(0, 12),
      skippedCount: parsed.skipped.length,
      warnings: parsed.warnings,
      duplicates: plan.duplicates,
      created: plan.create.map(summarize),
      updated: plan.update.map(summarize),
    });
  });
}
