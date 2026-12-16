import { monthRange, nyDateString, weekRange } from "../lib/time";
import { MISTAKE_OPTIONS, SETUP_OPTIONS, type TradeFilters } from "../lib/types";

export function Filters({ filters, action }: { filters: TradeFilters; action: string }) {
  const today = nyDateString(new Date());
  const week = weekRange(today);
  const month = monthRange(today);
  const preset = (from: string, to: string, label: string) => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (filters.account !== "all") params.set("account", filters.account);
    if (filters.setup) params.set("setup", filters.setup);
    if (filters.symbol) params.set("symbol", filters.symbol);
    if (filters.mistake) params.set("mistake", filters.mistake);
    if (filters.sample !== "all") params.set("sample", filters.sample);
    const query = params.toString();
    return <a href={query ? `${action}?${query}` : action}>{label}</a>;
  };
  return (
    <form className="panel" action={action} method="get" style={{ padding: 12 }}>
      <div className="presets">
        {preset(today, today, "Today")}
        {week ? preset(week.from, week.to, "This week") : null}
        {month ? preset(month.from, month.to, "This month") : null}
        {preset("", "", "All")}
      </div>
      <div className="filters" style={{ marginTop: 10 }}>
        <label className="field">
          <span>Account</span>
          <select name="account" defaultValue={filters.account}>
            <option value="all">Real and paper</option>
            <option value="real">Real money</option>
            <option value="paper">Paper</option>
          </select>
        </label>
        <label className="field">
          <span>From</span>
          <input name="from" type="date" defaultValue={filters.from} />
        </label>
        <label className="field">
          <span>To</span>
          <input name="to" type="date" defaultValue={filters.to} />
        </label>
        <label className="field">
          <span>Setup</span>
          <select name="setup" defaultValue={filters.setup}>
            <option value="">Any setup</option>
            {SETUP_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Symbol</span>
          <input name="symbol" defaultValue={filters.symbol} placeholder="SOUN" autoCapitalize="characters" />
        </label>
        <label className="field">
          <span>Mistake</span>
          <select name="mistake" defaultValue={filters.mistake}>
            <option value="">Any</option>
            {MISTAKE_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Sample trades</span>
          <select name="sample" defaultValue={filters.sample}>
            <option value="all">Show sample</option>
            <option value="hide">Hide sample</option>
            <option value="only">Only sample</option>
          </select>
        </label>
        <div className="field" style={{ justifyContent: "end" }}>
          <span>Apply</span>
          <button className="button" type="submit">Filter</button>
        </div>
      </div>
    </form>
  );
}
