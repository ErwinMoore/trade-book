import { Flash, Money } from "../../components/ui";
import { loadBook } from "../../lib/load";
import { buildStats } from "../../lib/stats";
import { nyDateString } from "../../lib/time";
import { EMPTY_FILTERS, RULES, type RuleId } from "../../lib/types";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const sp = await searchParams;
  const today = nyDateString(new Date());
  const requested = one(sp, "day");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today;
  const stats = buildStats(book.trades, book.checks, EMPTY_FILTERS);
  const days = [...new Set([today, ...book.trades.map((trade) => nyDateString(new Date(trade.openedAt))), ...book.checks.map((check) => check.tradingDay)])].sort().reverse().slice(0, 24);
  const check = book.checks.find((item) => item.tradingDay === day);
  const dayPnl = stats.byDay.get(day) ?? 0;
  const values: Record<RuleId, boolean | null> = {
    stopAfterFill: check?.stopAfterFill ?? null,
    noChasing: check?.noChasing ?? null,
    waitedForNewHigh: check?.waitedForNewHigh ?? null,
    stoppedAfterTwo: check?.stoppedAfterTwo ?? null,
    positionHalfAccount: check?.positionHalfAccount ?? null,
  };
  return (
    <>
      <Flash notice={one(sp, "saved") ? "Checklist saved. It is included in the book stats." : ""} error={typeof sp.error === "string" ? sp.error : undefined} />
      <h1>Daily rules</h1>
      <p className="lede">One checklist per New York trading day. Days that keep every rule are separated from days that miss one, on the book.</p>
      <p>All rules kept: <Money value={stats.rules.pnlWhenAllKept} /> · A rule missed: <Money value={stats.rules.pnlWhenAnyMissed} /></p>
      <div className="presets">
        {days.map((item) => <a key={item} href={`/rules?day=${item}`}>{item.slice(5)}{item === today ? " today" : ""}</a>)}
      </div>
      <section className="section">
        <h2>{day}</h2>
        <p>Closed P&amp;L entered this day: <Money value={dayPnl} /></p>
        <form method="post" action="/api/checks" className="check-grid">
          <input type="hidden" name="tradingDay" value={day} />
          {RULES.map((rule) => (
            <label className="check" key={rule.id}>
              <input type="hidden" name={rule.id} value="0" />
              <input type="checkbox" name={rule.id} value="1" defaultChecked={values[rule.id] === true} />
              {rule.label}
            </label>
          ))}
          <button className="button" type="submit">Save checklist</button>
        </form>
      </section>
    </>
  );
}
