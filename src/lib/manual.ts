import { UserError } from "./errors";
import { roundMoney, roundPx } from "./money";
import { parseNyInput } from "./time";
import {
  MISTAKE_OPTIONS,
  SETUP_OPTIONS,
  type AccountType,
  type JournalTrade,
  type MistakeId,
  type SetupId,
  type TradeSide,
} from "./types";

export type ManualDraft = {
  symbol: string;
  side: TradeSide;
  accountType: AccountType;
  quantity: number;
  averageEntry: number | null;
  averageExit: number | null;
  fees: number;
  openedAt: string;
  closedAt: string | null;
  plannedStop: number | null;
  setup: SetupId | null;
  mistakes: MistakeId[];
  notes: string;
  status: "open" | "closed";
  netPnl: number | null;
};

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalNumber(raw: string): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function draftFromForm(form: FormData): ManualDraft {
  const symbol = text(form, "symbol").toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)) {
    throw new UserError("Enter a stock symbol, like SOUN.");
  }
  const side = text(form, "side");
  if (side !== "long" && side !== "short" && side !== "unspecified") throw new UserError("Choose long or short.");
  const accountType = text(form, "accountType");
  if (accountType !== "real" && accountType !== "paper") throw new UserError("Choose real money or paper.");
  const quantity = optionalNumber(text(form, "quantity"));
  if (quantity == null || quantity <= 0 || quantity > 10_000_000) throw new UserError("Enter the share quantity.");
  const entryRaw = text(form, "averageEntry");
  const averageEntry = entryRaw ? optionalNumber(entryRaw) : null;
  if (entryRaw && (averageEntry == null || averageEntry <= 0 || averageEntry > 1_000_000)) {
    throw new UserError("Enter the entry price.");
  }
  if (averageEntry == null && text(form, "pricesOptional") !== "1") throw new UserError("Enter the entry price.");
  const exitRaw = text(form, "averageExit");
  const averageExit = exitRaw ? optionalNumber(exitRaw) : null;
  if (exitRaw && (averageExit == null || averageExit <= 0 || averageExit > 1_000_000)) {
    throw new UserError("Enter an exit price, or leave it blank if the trade is still open.");
  }
  const fees = optionalNumber(text(form, "fees") || "0");
  if (fees == null || fees < -10_000 || fees > 100_000) throw new UserError("Enter the fees, or 0.");
  const opened = parseNyInput(text(form, "openedAt"));
  if (!opened) throw new UserError("Enter the entry time in New York time.");
  const closedRaw = text(form, "closedAt");
  const closed = closedRaw ? parseNyInput(closedRaw) : null;
  if (closedRaw && !closed) throw new UserError("Enter the exit time in New York time.");
  if (averageExit != null && !closed) throw new UserError("Add the exit time, in New York time.");
  if (closed && averageExit == null) throw new UserError("Add the exit price, or clear the exit time if it is still open.");
  if (closed && closed.getTime() < opened.getTime()) throw new UserError("The exit time is before the entry time.");
  const stopRaw = text(form, "plannedStop");
  const plannedStop = stopRaw ? optionalNumber(stopRaw) : null;
  if (stopRaw && (plannedStop == null || plannedStop <= 0 || plannedStop > 1_000_000)) {
    throw new UserError("Enter the planned stop price, or leave it blank.");
  }
  const setupRaw = text(form, "setup");
  const setup = SETUP_OPTIONS.find((item) => item.id === setupRaw)?.id ?? null;
  if (setupRaw && !setup) throw new UserError("Choose a setup, or leave it blank.");
  const mistakes = [...new Set(form.getAll("mistake").map(String))].filter((tag): tag is MistakeId =>
    MISTAKE_OPTIONS.some((item) => item.id === tag),
  );
  const notes = text(form, "notes").slice(0, 8000);
  const status = averageExit != null && closed ? "closed" : "open";
  const gross =
    averageEntry == null || !closed
      ? null
      : side === "short"
        ? (averageEntry - averageExit!) * quantity
        : (averageExit! - averageEntry) * quantity;
  return {
    symbol,
    side,
    accountType,
    quantity,
    averageEntry: averageEntry == null ? null : roundPx(averageEntry),
    averageExit: averageExit == null ? null : roundPx(averageExit),
    fees: roundMoney(fees),
    openedAt: opened.toISOString(),
    closedAt: closed ? closed.toISOString() : null,
    plannedStop: plannedStop == null ? null : roundPx(plannedStop),
    setup,
    mistakes,
    notes,
    status,
    netPnl: gross == null ? null : roundMoney(gross - fees),
  };
}

export function executionChanged(trade: JournalTrade, draft: ManualDraft): boolean {
  if (trade.symbol !== draft.symbol || trade.side !== draft.side) return true;
  if (trade.quantity !== draft.quantity) return true;
  if (trade.averageEntry !== draft.averageEntry) return true;
  if ((trade.averageExit ?? null) !== draft.averageExit) return true;
  if (trade.fees !== draft.fees) return true;
  if (trade.openedAt.slice(0, 16) !== draft.openedAt.slice(0, 16)) return true;
  if ((trade.closedAt?.slice(0, 16) ?? "") !== (draft.closedAt?.slice(0, 16) ?? "")) return true;
  return false;
}
