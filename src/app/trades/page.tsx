import { Filters } from "../../components/filters";
import { Flash, TradeCard } from "../../components/ui";
import { filtersFrom } from "../../lib/filters";
import { loadBook } from "../../lib/load";
import { buildStats } from "../../lib/stats";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function TradesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const sp = await searchParams;
  const filters = filtersFrom(sp);
  const stats = buildStats(book.trades, book.checks, filters);
  const imported = one(sp, "imported");
  const notice = imported
    ? `Imported ${imported} new round trips, updated ${one(sp, "updated") || "0"}, skipped ${one(sp, "duplicates") || "0"} duplicate fills.`
    : one(sp, "deleted")
      ? "Trade deleted."
      : "";
  return (
    <>
      <Flash error={one(sp, "error")} notice={notice} />
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Trades</h1>
        <a className="button" href="/trades/new">Add trade</a>
      </div>
      <p className="lede">{stats.summary.closed} closed in this filter. P&amp;L is booked when the position is flat. Times are New York.</p>
      <Filters filters={filters} action="/trades" />
      <section className="section">
        {stats.filtered.length === 0 ? <p className="lede">No trades in this filter.</p> : stats.filtered.slice(0, 100).map((trade) => <TradeCard key={trade.id} trade={trade} />)}
        {stats.filtered.length > 100 ? <p className="lede">Showing the latest 100 of {stats.filtered.length}. Use the dates to see the rest. The book totals use every trade in the filter.</p> : null}
      </section>
    </>
  );
}
