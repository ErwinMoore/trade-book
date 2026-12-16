import { Breakdown, Fee, Flash, Money, TradeCard } from "../components/ui";
import { Filters } from "../components/filters";
import { filtersFrom } from "../lib/filters";
import { loadBook } from "../lib/load";
import { scoreTotal } from "../lib/money";
import { buildStats } from "../lib/stats";
import { nyDateString } from "../lib/time";
import { SCORE_GOAL } from "../lib/types";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const sp = await searchParams;
  const filters = filtersFrom(sp);
  const stats = buildStats(book.trades, book.checks, filters);
  const sampleCount = book.trades.filter((trade) => trade.sample).length;
  const today = nyDateString(new Date());
  const todayCheck = book.checks.find((check) => check.tradingDay === today);
  const baseline = book.scorecards.find((card) => card.kind === "baseline");
  const notice = one(sp, "cleared")
    ? "Sample trades are cleared. The baseline score for the week ending Dec 11, 2026 is still here."
    : one(sp, "restored")
      ? "Sample trades are loaded again."
      : "";
  const open = stats.filtered.filter((trade) => trade.status === "open");
  const recent = stats.filtered.filter((trade) => trade.status === "closed").slice(0, 4);
  const { summary } = stats;
  return (
    <>
      <Flash error={one(sp, "error")} notice={notice} />
      <p className="kicker">New York time</p>
      <h1>The book</h1>
      {sampleCount > 0 ? (
        <div className="banner">
          <p>These include sample trades, so the book is not empty. Clear them before you import your own.</p>
          <form method="post" action="/api/sample">
            <input type="hidden" name="intent" value="clear" />
            <button className="button" type="submit">Clear sample trades</button>
          </form>
        </div>
      ) : (
        <form method="post" action="/api/sample">
          <input type="hidden" name="intent" value="restore" />
          <button className="button ghost" type="submit">Load sample trades</button>
        </form>
      )}
      <section className="hero section">
        <p className="kicker">Net P&amp;L</p>
        <div className="hero-num"><Money value={summary.netPnl} /></div>
        <p className="lede">{summary.closed} closed · {summary.open} open · fees <Fee value={summary.fees} /></p>
        <div className="actions">
          <a className="button" href="/import">Import CSV</a>
          <a className="button ghost" href="/trades/new">Add trade</a>
        </div>
      </section>
      <Filters filters={filters} action="/" />
      <section className="stat-grid section">
        <div className="stat"><span>Win rate</span><b>{summary.winRate == null ? "—" : `${Math.round(summary.winRate * 100)}%`}</b><span>{summary.wins} of {summary.closed}</span></div>
        <div className="stat"><span>Average win</span>{summary.averageWin == null ? <b>—</b> : <Money value={summary.averageWin} />}</div>
        <div className="stat"><span>Average loss</span>{summary.averageLoss == null ? <b>—</b> : <Money value={summary.averageLoss} />}</div>
        <div className="stat"><span>Profit factor</span><b>{summary.profitFactorLabel}</b></div>
        <div className="stat"><span>Expectancy</span>{summary.expectancy == null ? <b>—</b> : <Money value={summary.expectancy} />}<span>Average per trade</span></div>
        <div className="stat"><span>Largest win</span>{summary.largestWin == null ? <b>—</b> : <Money value={summary.largestWin} />}</div>
        <div className="stat"><span>Largest loss</span>{summary.largestLoss == null ? <b>—</b> : <Money value={summary.largestLoss} />}</div>
        <div className="stat"><span>Fees</span><Fee value={summary.fees} /></div>
      </section>
      {open.length > 0 ? (
        <section className="section">
          <h2>Open</h2>
          {open.map((trade) => <TradeCard key={trade.id} trade={trade} />)}
        </section>
      ) : null}
      <section className="section">
        <h2>Recent</h2>
        {recent.length === 0 ? <p className="lede">No closed trades in this filter. Import a CSV or add one by hand.</p> : recent.map((trade) => <TradeCard key={trade.id} trade={trade} />)}
        <a href="/trades">All trades</a>
      </section>
      <div className="split">
        <Breakdown title="By setup" rows={stats.bySetup} />
        <Breakdown title="By time of day" rows={stats.bySession} note="Premarket is 4:00–9:30, the open is 9:30–10:00, and later is everything else. New York time, from the entry." />
      </div>
      <div className="split">
        <Breakdown title="By price" rows={stats.byPrice} note="Buckets use the average entry price." />
        <Breakdown title="What mistakes cost" rows={stats.byMistake} note="A trade with two mistake tags is counted in each, so these totals can add up to more than net P&L." />
      </div>
      <section className="section panel" style={{ padding: 14 }}>
        <h2>Daily rules</h2>
        <p className="lede">
          {stats.rules.loggedDays === 0
            ? "Log a checklist on a trading day and it will show up against that day's P&L."
            : `${stats.rules.perfectDays} of ${stats.rules.loggedDays} logged days kept every rule.`}
        </p>
        <p>All rules kept: <Money value={stats.rules.pnlWhenAllKept} /></p>
        <p>A rule missed: <Money value={stats.rules.pnlWhenAnyMissed} /></p>
        <p className="muted">Not logged: the P&amp;L on those days is separate, <Money value={stats.rules.pnlWhenNotLogged} />.</p>
        <p className="lede">{todayCheck ? "Today's checklist is saved." : "Today's checklist is still open."}</p>
        <a className="button ghost" href={`/rules?day=${today}`}>Checklist for today</a>
      </section>
      {baseline ? (
        <p className="lede">
          Baseline week ending Dec 11, 2026: {scoreTotal(baseline)} out of 60. Goal is {SCORE_GOAL} out of 60.{" "}
          <a href="/scorecard">Scorecard</a>
        </p>
      ) : null}
      <p className="lede"><a href="/api/export">Export JSON</a> · <a href="/api/trades">Trades API</a></p>
    </>
  );
}
