import { Money, TradeCard } from "../../components/ui";
import { loadBook } from "../../lib/load";
import { buildStats } from "../../lib/stats";
import { addDays, dayLabel, monthCells, monthLabel, monthRange, nyDateString, shiftMonth, weekRange } from "../../lib/time";
import { EMPTY_FILTERS } from "../../lib/types";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const sp = await searchParams;
  const today = nyDateString(new Date());
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(one(sp, "date")) ? one(sp, "date") : today;
  const view = one(sp, "view") === "week" || one(sp, "view") === "day" ? one(sp, "view") : "month";
  const [year, month] = selected.split("-").map(Number);
  const stats = buildStats(book.trades, book.checks, EMPTY_FILTERS);
  const cells = monthCells(year, month);
  const prev = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);
  const week = weekRange(selected);
  const weekDays = week ? Array.from({ length: 7 }, (_, index) => addDays(week.from, index)!) : [];
  const dayTrades = stats.filtered.filter((trade) => nyDateString(new Date(trade.openedAt)) === selected);
  const dayPnl = stats.byDay.get(selected) ?? 0;
  const href = (date: string, nextView = view) => `/calendar?date=${date}&view=${nextView}`;
  return (
    <>
      <h1>Calendar</h1>
      <p className="lede">P&amp;L is booked on the New York day you entered the trade. A position still open is not in the total.</p>
      <div className="presets">
        <a href={href(selected, "month")}>Month</a>
        <a href={href(selected, "week")}>Week</a>
        <a href={href(selected, "day")}>Day</a>
      </div>
      {view === "month" ? (
        <section className="section">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <a href={`/calendar?date=${prev.year}-${String(prev.month).padStart(2, "0")}-01&view=month`}>Previous</a>
            <strong>{monthLabel(year, month)}</strong>
            <a href={`/calendar?date=${next.year}-${String(next.month).padStart(2, "0")}-01&view=month`}>Next</a>
          </div>
          <div className="month" style={{ marginTop: 10 }}>
            {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => <div className="dow" key={`${label}${index}`}>{label}</div>)}
            {cells.map((date, index) => {
              if (!date) return <div className="day empty" key={`e${index}`} />;
              const pnl = stats.byDay.get(date);
              return (
                <a className={`day${date === today ? " today" : ""}${date === selected ? " selected" : ""}`} key={date} href={href(date, "day")}>
                  <span>{Number(date.slice(8))}</span>
                  {pnl != null && pnl !== 0 ? <span className="tiny"><Money value={pnl} /></span> : null}
                </a>
              );
            })}
          </div>
          {monthRange(selected) ? <p className="lede">Month net <Money value={[...stats.byDay.entries()].filter(([day]) => day.startsWith(selected.slice(0, 7))).reduce((sum, [, pnl]) => sum + pnl, 0)} /></p> : null}
        </section>
      ) : null}
      {view === "week" && week ? (
        <section className="section">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <a href={href(addDays(week.from, -7)!, "week")}>Previous</a>
            <strong>{week.from.slice(5)} – {week.to.slice(5)}</strong>
            <a href={href(addDays(week.from, 7)!, "week")}>Next</a>
          </div>
          <div className="week-grid" style={{ marginTop: 10 }}>
            {weekDays.map((date) => {
              const pnl = stats.byDay.get(date) ?? 0;
              const count = stats.filtered.filter((trade) => nyDateString(new Date(trade.openedAt)) === date && trade.status === "closed").length;
              return (
                <a className={`card week-day${date === selected ? " selected" : ""}`} key={date} href={href(date, "day")}>
                  <strong>{dayLabel(date)}</strong>
                  <div>{count ? <Money value={pnl} /> : <span className="muted">No closes</span>}</div>
                </a>
              );
            })}
          </div>
          <p>Week net <Money value={weekDays.reduce((sum, date) => sum + (stats.byDay.get(date) ?? 0), 0)} /></p>
        </section>
      ) : null}
      {view === "day" ? (
        <section className="section">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <a href={href(addDays(selected, -1)!, "day")}>Previous</a>
            <strong>{dayLabel(selected)}</strong>
            <a href={href(addDays(selected, 1)!, "day")}>Next</a>
          </div>
          <p>Day net <Money value={dayPnl} /></p>
          {dayTrades.length === 0 ? <p className="lede">No trades entered this day.</p> : dayTrades.map((trade) => <TradeCard key={trade.id} trade={trade} />)}
          <a href={`/rules?day=${selected}`}>Rules for this day</a>
        </section>
      ) : null}
    </>
  );
}
