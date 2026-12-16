import { fillExternalId } from "./grouping";
import { roundMoney } from "./money";
import { parseBrokerTimestamp } from "./time";
import {
  MISTAKE_OPTIONS,
  SETUP_OPTIONS,
  type AccountType,
  type BrokerName,
  type FillSide,
  type MistakeId,
  type NormalizedFill,
  type SetupId,
} from "./types";

export type SkippedRow = { row: number; reason: string };

export type ParseResult = {
  fills: NormalizedFill[];
  skipped: SkippedRow[];
  warnings: string[];
};

export type ColumnMapping = {
  symbol: string;
  side: string;
  quantity: string;
  price: string;
  datetime: string;
  date: string;
  time: string;
  fee: string;
  orderId: string;
};

export type SniffedFormat = "webull" | "moomoo" | "lightspeed" | "tradervue" | "tradervue-executions" | null;

const MAX_ROWS = 20000;

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const char = src[i];
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  return rows;
}

export function normHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, " ");
}

function headerMap(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((header, index) => {
    const key = normHeader(header);
    if (key && !map.has(key)) map.set(key, index);
  });
  return map;
}

function cell(row: string[], headers: Map<string, number>, name: string): string {
  const index = headers.get(name);
  if (index == null) return "";
  return (row[index] ?? "").trim();
}

export function parseNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  let text = raw.trim();
  if (!text || text === "--" || text.toLowerCase() === "n/a") return null;
  text = text.replace(/^@/, "").replace(/[$,]/g, "").replace(/\s/g, "");
  if (text.startsWith("(") && text.endsWith(")")) text = `-${text.slice(1, -1)}`;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export function parseSide(raw: string): FillSide | null {
  const text = raw.trim().toLowerCase().replace(/[._]+/g, " ").replace(/\s+/g, " ");
  if (!text) return null;
  if (text.startsWith("buy to cover") || text === "cover" || text === "bc") return "buy";
  if (
    text.startsWith("sell short") ||
    text.startsWith("short sale") ||
    text === "short" ||
    text === "ss" ||
    text === "sshort"
  ) {
    return "sell";
  }
  if (text.startsWith("buy") || text === "b" || text === "bot" || text === "long buy") return "buy";
  if (text.startsWith("sell") || text === "s" || text === "sld" || text === "long sell") return "sell";
  return null;
}

export function isOptionSymbol(symbol: string, name = ""): boolean {
  const compact = symbol.toUpperCase().replace(/\s/g, "");
  if (/\d{6}[CP]\d{5,8}$/.test(compact)) return true;
  const blob = `${symbol} ${name}`.toUpperCase();
  return /\b(CALL|PUT)\b/.test(blob);
}

export function sniffFormat(headers: string[]): SniffedFormat {
  const names = new Set(headers.map(normHeader));
  const has = (name: string) => names.has(name);
  if (has("fill qty") && has("fill price") && has("fill time")) return "moomoo";
  if (has("buy/sell") && (has("raw exec. time") || has("execution time")) && has("principal amount")) return "lightspeed";
  if (has("entry price") && has("exit price") && (has("open datetime") || has("open date") || has("volume"))) {
    return "tradervue";
  }
  if (has("symbol") && has("filled") && (has("avg price") || has("average price")) && has("filled time")) return "webull";
  if (has("date") && has("time") && has("symbol") && has("quantity") && has("price")) return "tradervue-executions";
  return null;
}

function emptyMapping(): ColumnMapping {
  return { symbol: "", side: "", quantity: "", price: "", datetime: "", date: "", time: "", fee: "", orderId: "" };
}

const SYNONYMS: Record<keyof ColumnMapping, string[]> = {
  symbol: ["symbol", "ticker", "stock", "instrument"],
  side: ["side", "action", "buy/sell", "b/s", "direction"],
  quantity: ["quantity", "qty", "shares", "filled", "fill qty", "filled qty"],
  price: ["price", "fill price", "avg price", "average price", "trade price"],
  datetime: ["datetime", "timestamp", "filled time", "fill time", "raw exec. time", "execution time"],
  date: ["date", "trade date"],
  time: ["time", "clock"],
  fee: ["fee", "fees", "commission", "commission amount"],
  orderId: ["order id", "orderid", "trade number", "execution id"],
};

export function suggestMapping(headers: string[]): ColumnMapping {
  const names = headers.map((header) => ({ raw: header.trim(), key: normHeader(header) }));
  const mapping = emptyMapping();
  for (const key of Object.keys(SYNONYMS) as Array<keyof ColumnMapping>) {
    const hit = names.find((header) => SYNONYMS[key].includes(header.key));
    if (hit) mapping[key] = hit.raw;
  }
  return mapping;
}

function mappingReady(mapping: ColumnMapping): boolean {
  const hasWhen = Boolean(mapping.datetime || mapping.date);
  return Boolean(mapping.symbol && mapping.quantity && mapping.price && hasWhen);
}

type Build = {
  broker: BrokerName;
  accountType: AccountType;
  accountKey?: string;
  symbol: string;
  side: FillSide;
  quantity: number;
  price: number;
  fee?: number;
  filledAt: string;
  orderId?: string;
  note?: string;
  setup?: SetupId | null;
  mistakes?: MistakeId[];
};

function makeFill(input: Build): NormalizedFill {
  const symbol = input.symbol.trim().toUpperCase();
  const draft = {
    broker: input.broker,
    accountKey: input.accountKey?.trim() ?? "",
    symbol,
    side: input.side,
    quantity: input.quantity,
    price: input.price,
    filledAt: input.filledAt,
    orderId: input.orderId,
  };
  return {
    externalId: fillExternalId(draft),
    broker: input.broker,
    accountKey: draft.accountKey,
    accountType: input.accountType,
    symbol,
    side: input.side,
    quantity: input.quantity,
    price: input.price,
    fee: roundMoney(input.fee ?? 0),
    filledAt: input.filledAt,
    note: input.note,
    setup: input.setup,
    mistakes: input.mistakes,
  };
}

function deadStatus(status: string, quantity: number): boolean {
  if (quantity > 0) return false;
  const text = status.trim().toLowerCase();
  if (!text) return true;
  return /cancel|fail|reject|pending|working|expired/.test(text) || text === "filled";
}

function absorbTags(raw: string): { setup: SetupId | null; mistakes: MistakeId[]; leftover: string[] } {
  const setupByLabel = new Map(SETUP_OPTIONS.map((item) => [item.label.toLowerCase(), item.id]));
  const mistakeByLabel = new Map(MISTAKE_OPTIONS.map((item) => [item.label.toLowerCase(), item.id]));
  let setup: SetupId | null = null;
  const mistakes: MistakeId[] = [];
  const leftover: string[] = [];
  for (const part of raw.split(/[|,;/]/).map((item) => item.trim()).filter(Boolean)) {
    const key = part.toLowerCase();
    const foundSetup = setupByLabel.get(key);
    const foundMistake = mistakeByLabel.get(key);
    if (foundSetup && !setup) setup = foundSetup;
    else if (foundMistake && !mistakes.includes(foundMistake)) mistakes.push(foundMistake);
    else leftover.push(part);
  }
  return { setup, mistakes, leftover };
}

function parseWebull(table: string[][], accountType: AccountType): ParseResult {
  const headers = headerMap(table[0]);
  const fills: NormalizedFill[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const rowNumber = i + 1;
    const symbol = cell(row, headers, "symbol");
    const name = cell(row, headers, "name");
    if (isOptionSymbol(symbol, name)) {
      skipped.push({ row: rowNumber, reason: `${symbol || "Option"} skipped. Options are not imported.` });
      continue;
    }
    const quantity = parseNumber(cell(row, headers, "filled"));
    const status = cell(row, headers, "status");
    if (quantity == null || deadStatus(status, quantity)) {
      skipped.push({ row: rowNumber, reason: status ? `${status} with nothing filled` : "No filled quantity" });
      continue;
    }
    const side = parseSide(cell(row, headers, "side"));
    const price = parseNumber(cell(row, headers, "avg price")) || parseNumber(cell(row, headers, "price"));
    const when = parseBrokerTimestamp(cell(row, headers, "filled time"));
    if (!symbol || !side || price == null || price <= 0 || !when) {
      skipped.push({ row: rowNumber, reason: "Missing symbol, side, average price, or filled time" });
      continue;
    }
    fills.push(makeFill({ broker: "webull", accountType, symbol, side, quantity, price, filledAt: when }));
  }
  return { fills, skipped, warnings: ["Webull's order export has no fee column, so fees are 0 until you edit the trade."] };
}

function feeFromTotalOrParts(row: string[], headers: Map<string, number>, parts: string[]): number {
  const total = cell(row, headers, "total");
  if (total !== "") {
    const parsed = parseNumber(total);
    if (parsed != null) return parsed;
  }
  return parts.reduce((sum, name) => sum + (parseNumber(cell(row, headers, name)) ?? 0), 0);
}

function parseMoomoo(table: string[][], accountType: AccountType): ParseResult {
  const headers = headerMap(table[0]);
  const fills: NormalizedFill[] = [];
  const skipped: SkippedRow[] = [];
  const warnings: string[] = [];
  let parent: { symbol: string; side: FillSide; status: string } | null = null;
  const feeParts = [
    "commission",
    "platform fees",
    "settlement fees",
    "consolidated audit trail fees",
    "trading activity fees",
    "options regulatory fees",
    "occ fees",
  ];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const rowNumber = i + 1;
    let symbol = cell(row, headers, "symbol");
    let sideRaw = cell(row, headers, "side");
    let status = cell(row, headers, "status");
    const continuation = !symbol && !sideRaw;
    if (continuation) {
      if (!parent) {
        skipped.push({ row: rowNumber, reason: "Fill row with no order above it" });
        continue;
      }
      symbol = parent.symbol;
      sideRaw = parent.side === "buy" ? "Buy" : "Sell";
      status = parent.status;
    }
    const currency = cell(row, headers, "currency");
    if (currency && currency.toUpperCase() !== "USD") {
      skipped.push({ row: rowNumber, reason: `${currency} row skipped. Only US dollar stocks are imported.` });
      parent = null;
      continue;
    }
    if (isOptionSymbol(symbol, cell(row, headers, "name"))) {
      skipped.push({ row: rowNumber, reason: `${symbol} skipped. Options are not imported.` });
      parent = null;
      continue;
    }
    const quantity = parseNumber(cell(row, headers, "fill qty"));
    const side = parseSide(sideRaw);
    if (quantity == null || deadStatus(status, quantity)) {
      skipped.push({ row: rowNumber, reason: status ? `${status} with nothing filled` : "No fill quantity" });
      if (!continuation) parent = null;
      continue;
    }
    const price = parseNumber(cell(row, headers, "fill price"));
    const when = parseBrokerTimestamp(cell(row, headers, "fill time"));
    if (!symbol || !side || price == null || price <= 0 || !when) {
      skipped.push({ row: rowNumber, reason: "Missing symbol, side, fill price, or fill time" });
      continue;
    }
    const fee = feeFromTotalOrParts(row, headers, feeParts);
    fills.push(makeFill({ broker: "moomoo", accountType, symbol, side, quantity, price, fee, filledAt: when }));
    if (!continuation) parent = { symbol: symbol.toUpperCase(), side, status };
  }
  if (!headers.has("total") && !feeParts.some((name) => headers.has(name))) {
    warnings.push("No fee columns were found, so fees are 0.");
  }
  return { fills, skipped, warnings };
}

function parseLightspeed(table: string[][], accountType: AccountType): ParseResult {
  const headers = headerMap(table[0]);
  const fills: NormalizedFill[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const rowNumber = i + 1;
    const security = cell(row, headers, "security type").toLowerCase();
    const symbol = cell(row, headers, "symbol");
    if (/put|call|option/.test(security) || isOptionSymbol(symbol)) {
      skipped.push({ row: rowNumber, reason: `${symbol || "Option"} skipped. Options are not imported.` });
      continue;
    }
    const currency = cell(row, headers, "currency code");
    if (currency && currency.toUpperCase() !== "USD") {
      skipped.push({ row: rowNumber, reason: `${currency} row skipped. Only US dollar stocks are imported.` });
      continue;
    }
    const quantity = Math.abs(parseNumber(cell(row, headers, "qty")) ?? 0);
    const side = parseSide(cell(row, headers, "buy/sell")) ?? parseSide(cell(row, headers, "side"));
    const price = parseNumber(cell(row, headers, "price"));
    const when =
      parseBrokerTimestamp(cell(row, headers, "raw exec. time")) ||
      parseBrokerTimestamp(`${cell(row, headers, "trade date")} ${cell(row, headers, "execution time")}`);
    if (!symbol || !side || !(quantity > 0) || price == null || price <= 0 || !when) {
      skipped.push({ row: rowNumber, reason: "Missing symbol, buy/sell, quantity, price, or execution time" });
      continue;
    }
    const principal = parseNumber(cell(row, headers, "principal amount"));
    const net = parseNumber(cell(row, headers, "net amount"));
    let fee = 0;
    if (principal != null && net != null) fee = Math.abs(Math.abs(net) - Math.abs(principal));
    else {
      fee = ["commission amount", "feesec", "feemf", "fee1", "fee2", "fee3", "feestamp", "feetaf", "fee4"].reduce(
        (sum, name) => sum + (parseNumber(cell(row, headers, name)) ?? 0),
        0,
      );
    }
    fills.push(
      makeFill({
        broker: "lightspeed",
        accountType,
        accountKey: cell(row, headers, "account number"),
        symbol,
        side,
        quantity,
        price,
        fee,
        filledAt: when,
        orderId: cell(row, headers, "trade number"),
      }),
    );
  }
  return {
    fills,
    skipped,
    warnings: [
      "Times with no zone are read as New York time. Fees are the gap between principal and net amount when both columns are present.",
    ],
  };
}

function parseTradervueTrips(table: string[][], accountType: AccountType): ParseResult {
  const headers = headerMap(table[0]);
  const fills: NormalizedFill[] = [];
  const skipped: SkippedRow[] = [];
  const warnings = [
    "Times with no zone are read as New York time. This export is one row per completed trade, so each row becomes an entry fill and an exit fill.",
  ];
  if (headers.has("initial risk")) {
    warnings.push("Tradervue initial risk is a dollar amount, not a stop price, so it was not used. Add the planned stop on the trade.");
  }
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const rowNumber = i + 1;
    const symbol = cell(row, headers, "symbol");
    if (isOptionSymbol(symbol)) {
      skipped.push({ row: rowNumber, reason: `${symbol} skipped. Options are not imported.` });
      continue;
    }
    const sideRaw = cell(row, headers, "side").trim().toLowerCase();
    const long = sideRaw === "l" || sideRaw === "long" || sideRaw.startsWith("buy");
    const short = sideRaw === "s" || sideRaw === "short" || sideRaw.startsWith("sell");
    const entry = parseNumber(cell(row, headers, "entry price"));
    const exit = parseNumber(cell(row, headers, "exit price"));
    const quantity = parseNumber(cell(row, headers, "volume")) ?? parseNumber(cell(row, headers, "quantity"));
    const opened =
      parseBrokerTimestamp(cell(row, headers, "open datetime")) ||
      parseBrokerTimestamp(`${cell(row, headers, "open date")} ${cell(row, headers, "open time") || "12:00:00"}`);
    const closed =
      parseBrokerTimestamp(cell(row, headers, "close datetime")) ||
      parseBrokerTimestamp(`${cell(row, headers, "close date")} ${cell(row, headers, "close time") || "12:00:00"}`);
    if (!symbol || (!long && !short) || entry == null || exit == null || quantity == null || !(quantity > 0) || !opened || !closed) {
      skipped.push({ row: rowNumber, reason: "Missing symbol, side, prices, volume, or open and close times" });
      continue;
    }
    const commission = parseNumber(cell(row, headers, "commission")) ?? 0;
    const extraFees = parseNumber(cell(row, headers, "fees")) ?? 0;
    const gross = parseNumber(cell(row, headers, "gross p&l")) ?? parseNumber(cell(row, headers, "gross p/l"));
    const net = parseNumber(cell(row, headers, "net p&l")) ?? parseNumber(cell(row, headers, "net p/l"));
    let fee = commission + extraFees;
    if (fee === 0 && gross != null && net != null) fee = roundMoney(gross - net);
    const tags = absorbTags(cell(row, headers, "tags"));
    const noteParts = [cell(row, headers, "notes"), tags.leftover.length ? `Tradervue tags: ${tags.leftover.join(", ")}` : ""]
      .map((item) => item.trim())
      .filter(Boolean);
    const note = noteParts.join("\n");
    const entrySide: FillSide = long ? "buy" : "sell";
    const exitSide: FillSide = long ? "sell" : "buy";
    let exitAt = closed;
    if (exitAt <= opened) exitAt = new Date(new Date(opened).getTime() + 1000).toISOString();
    fills.push(
      makeFill({
        broker: "tradervue",
        accountType,
        symbol,
        side: entrySide,
        quantity,
        price: entry,
        fee: 0,
        filledAt: opened,
        note,
        setup: tags.setup,
        mistakes: tags.mistakes,
      }),
    );
    fills.push(
      makeFill({
        broker: "tradervue",
        accountType,
        symbol,
        side: exitSide,
        quantity,
        price: exit,
        fee,
        filledAt: exitAt,
      }),
    );
  }
  return { fills, skipped, warnings };
}

function namedFee(row: string[], headers: string[], name: string): number {
  const index = headers.findIndex((header) => normHeader(header) === name);
  if (index < 0) return 0;
  return parseNumber(row[index]) ?? 0;
}

function mappedCell(row: string[], headers: string[], mappingName: string): string {
  if (!mappingName) return "";
  const index = headers.findIndex((header) => normHeader(header) === normHeader(mappingName));
  if (index < 0) return "";
  return (row[index] ?? "").trim();
}

function parseGeneric(table: string[][], accountType: AccountType, mapping: ColumnMapping): ParseResult {
  const headers = table[0];
  const fills: NormalizedFill[] = [];
  const skipped: SkippedRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const rowNumber = i + 1;
    const symbol = mappedCell(row, headers, mapping.symbol);
    if (isOptionSymbol(symbol)) {
      skipped.push({ row: rowNumber, reason: `${symbol} skipped. Options are not imported.` });
      continue;
    }
    let quantity = parseNumber(mappedCell(row, headers, mapping.quantity));
    let side = parseSide(mappedCell(row, headers, mapping.side));
    if (!side && quantity != null && quantity < 0) {
      side = "sell";
      quantity = Math.abs(quantity);
    }
    if (quantity != null) quantity = Math.abs(quantity);
    const price = parseNumber(mappedCell(row, headers, mapping.price));
    const direct = parseBrokerTimestamp(mappedCell(row, headers, mapping.datetime));
    const date = mappedCell(row, headers, mapping.date);
    const time = mappedCell(row, headers, mapping.time);
    const when = direct || parseBrokerTimestamp(time ? `${date} ${time}` : date);
    const fee =
      (parseNumber(mappedCell(row, headers, mapping.fee)) ?? 0) +
      namedFee(row, headers, "transfee") +
      namedFee(row, headers, "ecnfee");
    if (!symbol || !side || quantity == null || !(quantity > 0) || price == null || price <= 0 || !when) {
      skipped.push({ row: rowNumber, reason: "Missing symbol, side, quantity, price, or time" });
      continue;
    }
    fills.push(
      makeFill({
        broker: "generic",
        accountType,
        symbol,
        side,
        quantity,
        price,
        fee,
        filledAt: when,
        orderId: mappedCell(row, headers, mapping.orderId),
      }),
    );
  }
  return { fills, skipped, warnings: [] };
}

export function parseBrokerCsv(
  text: string,
  options: {
    broker: BrokerName | "webull-paper";
    accountType: AccountType;
    mapping?: ColumnMapping;
    mappingConfirmed?: boolean;
  },
): ParseResult & { format: SniffedFormat; headers: string[]; suggested: ColumnMapping; needsMapping: boolean } {
  if (text.length > 2_000_000) throw new ParseError("That file is too large. Export a shorter date range.");
  const table = parseCsv(text);
  if (table.length === 0) {
    throw new ParseError("The file has no rows.");
  }
  if (table.length > MAX_ROWS) {
    throw new ParseError("That file has too many rows. Export a shorter date range.");
  }
  const headers = table[0];
  const format = sniffFormat(headers);
  const broker = options.broker === "webull-paper" ? "webull" : options.broker;
  const suggested = suggestMapping(headers);
  if (broker !== "generic") {
    const expected =
      broker === "webull"
        ? "webull"
        : broker === "moomoo"
          ? "moomoo"
          : broker === "lightspeed"
            ? "lightspeed"
            : format === "tradervue-executions"
              ? "tradervue-executions"
              : "tradervue";
    if (format && format !== expected && !(broker === "tradervue" && format === "tradervue-executions")) {
      throw new ParseError(`This file looks like ${formatLabel(format)}. Choose that source and preview again.`);
    }
    if (!format) throw new ParseError(`These columns don't look like a ${formatLabel(expected)} export.`);
  }
  let parsed: ParseResult;
  if (broker === "generic") {
    const mapping = options.mapping
      ? { ...emptyMapping(), ...stripEmpty(options.mapping) }
      : suggested;
    if (!options.mappingConfirmed || !mappingReady(mapping)) {
      return {
        fills: [],
        skipped: [],
        warnings: [],
        format,
        headers,
        suggested: { ...suggested, ...stripEmpty(options.mapping) },
        needsMapping: true,
      };
    }
    parsed = parseGeneric(table, options.accountType, mapping);
  } else if (format === "webull") parsed = parseWebull(table, options.accountType);
  else if (format === "moomoo") parsed = parseMoomoo(table, options.accountType);
  else if (format === "lightspeed") parsed = parseLightspeed(table, options.accountType);
  else if (format === "tradervue") parsed = parseTradervueTrips(table, options.accountType);
  else parsed = parseGeneric(table, options.accountType, suggested);
  const seen = new Set<string>();
  const fills: NormalizedFill[] = [];
  for (const fill of parsed.fills) {
    if (seen.has(fill.externalId)) {
      parsed.skipped.push({ row: 0, reason: `Duplicate fill in this file for ${fill.symbol}` });
      continue;
    }
    seen.add(fill.externalId);
    fills.push(fill);
  }
  return { ...parsed, fills, format, headers, suggested, needsMapping: false };
}

function stripEmpty(mapping: ColumnMapping | undefined): Partial<ColumnMapping> {
  if (!mapping) return {};
  const next: Partial<ColumnMapping> = {};
  for (const [key, value] of Object.entries(mapping) as Array<[keyof ColumnMapping, string]>) {
    if (value?.trim()) next[key] = value.trim();
  }
  return next;
}

function formatLabel(format: string): string {
  if (format === "webull") return "Webull";
  if (format === "moomoo") return "moomoo";
  if (format === "lightspeed") return "Lightspeed";
  if (format === "tradervue") return "Tradervue";
  if (format === "tradervue-executions") return "Tradervue executions";
  return "generic CSV";
}

export class ParseError extends Error {}
