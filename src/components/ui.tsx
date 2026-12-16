import { formatUsd, priceBucket, resultMultiple, riskPhrase, roundMoney } from "../lib/money";
import { nyDateString, nyStamp } from "../lib/time";
import { MISTAKE_OPTIONS, SETUP_OPTIONS, type JournalTrade } from "../lib/types";

export function Money({ value }: { value: number }) {
  const text = formatUsd(value);
  if (value > 0) {
    return <span className="num gain"><span aria-hidden="true">🟢 </span><span className="sr-only">Gain </span>{text}</span>;
  }
  if (value < 0) {
    return <span className="num loss"><span aria-hidden="true">🔴 </span><span className="sr-only">Loss </span>{text}</span>;
  }
  return <span className="num">{text}</span>;
}

export function Fee({ value }: { value: number }) {
  const abs = Math.abs(roundMoney(value)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <span className="num">{value < 0 ? `−$${abs}` : `$${abs}`}</span>;
}

export function TradeCard({ trade }: { trade: JournalTrade }) {
  const setup = SETUP_OPTIONS.find((item) => item.id === trade.setup);
  const phrase =
    trade.status === "closed" ? riskPhrase(resultMultiple(trade.netPnl, trade.averageEntry, trade.plannedStop, trade.quantity)) : null;
  return (
    <a className="card" href={`/trades/${trade.id}`}>
      <div className="card-top">
        <strong className="sym">{trade.symbol}</strong>
        {trade.side === "unspecified" ? null : <span className="pill">{trade.side}</span>}
        <span className={`pill ${trade.accountType}`}>{trade.accountType === "real" ? "Real" : "Paper"}</span>
        {trade.sample ? <span className="pill sample">Sample</span> : null}
        {trade.status === "open" ? <span className="pill open">Open</span> : null}
      </div>
      <div className="card-mid">
        <span className="muted">
          {trade.entryTimeKnown === false ? nyDateString(new Date(trade.openedAt)) : nyStamp(new Date(trade.openedAt))} NY
        </span>
        {trade.netPnl != null ? <Money value={trade.netPnl} /> : <span className="muted">Still open</span>}
      </div>
      <div className="card-tags">
        {setup ? <span className="pill">{setup.label}</span> : null}
        {trade.mistakes.map((id) => (
          <span className="pill" key={id}>{MISTAKE_OPTIONS.find((item) => item.id === id)?.label ?? id}</span>
        ))}
        {phrase ? <span className="muted">{phrase}</span> : null}
        {trade.averageEntry != null ? <span className="muted">{priceBucket(trade.averageEntry)}</span> : null}
        {trade.tags ? <span className="pill">{trade.tags}</span> : null}
      </div>
    </a>
  );
}

export function Breakdown({
  title,
  rows,
  note,
}: {
  title: string;
  rows: Array<{ id: string; label: string; pnl: number; trades: number }>;
  note?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.pnl)));
  return (
    <section className="section">
      <h2>{title}</h2>
      {note ? <p className="lede">{note}</p> : null}
      <div className="bars">
        {rows.map((row) => (
          <div className="bar-row" key={row.id}>
            <div className="bar-label">{row.label}</div>
            <div className="bar-track" aria-hidden="true">
              <div className={row.pnl >= 0 ? "bar-fill up" : "bar-fill down"} style={{ width: `${(Math.abs(row.pnl) / max) * 100}%` }} />
            </div>
            <div className="bar-meta">
              <span>{row.trades} {row.trades === 1 ? "trade" : "trades"}</span>
              <Money value={row.pnl} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Flash({ error, notice }: { error?: string; notice?: string }) {
  if (error) return <p className="flash bad">{error.slice(0, 300)}</p>;
  if (notice) return <p className="flash">{notice}</p>;
  return null;
}
