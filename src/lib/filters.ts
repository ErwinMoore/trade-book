import type { TradeFilters } from "./types";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export function filtersFrom(sp: Record<string, string | string[] | undefined>): TradeFilters {
  const account = one(sp, "account");
  const sample = one(sp, "sample");
  return {
    account: account === "real" || account === "paper" ? account : "all",
    from: /^\d{4}-\d{2}-\d{2}$/.test(one(sp, "from")) ? one(sp, "from") : "",
    to: /^\d{4}-\d{2}-\d{2}$/.test(one(sp, "to")) ? one(sp, "to") : "",
    setup: one(sp, "setup"),
    symbol: one(sp, "symbol").toUpperCase(),
    mistake: one(sp, "mistake"),
    sample: sample === "hide" || sample === "only" ? sample : "all",
  };
}

export function filterQuery(filters: TradeFilters, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  if (filters.account !== "all") params.set("account", filters.account);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.setup) params.set("setup", filters.setup);
  if (filters.symbol) params.set("symbol", filters.symbol);
  if (filters.mistake) params.set("mistake", filters.mistake);
  if (filters.sample !== "all") params.set("sample", filters.sample);
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (value) params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}
