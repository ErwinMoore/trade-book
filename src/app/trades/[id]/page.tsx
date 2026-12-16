import { notFound } from "next/navigation";
import { Flash, Fee, Money } from "../../../components/ui";
import { TradeForm } from "../../../components/trade-form";
import { loadBook } from "../../../lib/load";
import { formatPx, formatShares, resultMultiple, riskPerShare, riskPhrase, roundMoney, stopOnWrongSide } from "../../../lib/money";
import { nyStamp } from "../../../lib/time";
import { MISTAKE_OPTIONS, SETUP_OPTIONS } from "../../../lib/types";

export default async function TradePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const { id } = await params;
  const sp = await searchParams;
  const trade = book.trades.find((item) => item.id === id);
  if (!trade) notFound();
  const shots = book.shots.get(trade.id) ?? [];
  const setup = SETUP_OPTIONS.find((item) => item.id === trade.setup);
  const perShare = riskPerShare(trade.averageEntry, trade.plannedStop);
  const phrase = trade.status === "closed" ? riskPhrase(resultMultiple(trade.netPnl, trade.averageEntry, trade.plannedStop, trade.quantity)) : null;
  const saved = sp.saved ? "Saved." : "";
  return (
    <>
      <Flash error={typeof sp.error === "string" ? sp.error : undefined} notice={saved} />
      <p className="kicker">{trade.sample ? "Sample trade" : trade.broker}</p>
      <h1>{trade.symbol}</h1>
      <div className="card-top">
        <span className="pill">{trade.side}</span>
        <span className={`pill ${trade.accountType}`}>{trade.accountType === "real" ? "Real" : "Paper"}</span>
        {setup ? <span className="pill">{setup.label}</span> : null}
        {trade.mistakes.map((tag) => <span className="pill" key={tag}>{MISTAKE_OPTIONS.find((item) => item.id === tag)?.label}</span>)}
        {trade.tags ? <span className="pill">{trade.tags}</span> : null}
      </div>
      <section className="hero section">
        {trade.netPnl != null ? <div className="hero-num"><Money value={trade.netPnl} /></div> : <div className="hero-num">Open</div>}
        {trade.status === "open" ? <p className="lede">Open</p> : null}
        <p className="lede">
          {trade.averageEntry == null
            ? `${formatShares(trade.quantity)} volume in the Tradervue export. That file has no entry or exit price.`
            : `${formatShares(trade.quantity)} shares · entry ${formatPx(trade.averageEntry)}${trade.averageExit != null ? ` · exit ${formatPx(trade.averageExit)}` : ""}`}
          {trade.openQuantity > 0 && trade.averageEntry != null ? ` · ${formatShares(trade.openQuantity)} still open` : ""}
        </p>
        <p>
          {phrase
            ? phrase
            : trade.status === "open"
              ? "Still open, so there is no result against your risk yet."
              : "No planned stop yet, so this is not shown as a multiple of your risk."}
        </p>
        {perShare != null && trade.averageEntry != null ? <p className="muted">Planned risk {formatPx(perShare)} per share, {`$${roundMoney(perShare * trade.quantity).toFixed(2)}`} if the stop is hit.</p> : null}
        {stopOnWrongSide(trade.side, trade.averageEntry, trade.plannedStop) ? <p className="muted">The stop is on the wrong side of the entry. The distance is still used.</p> : null}
        <p className="muted">Fees <Fee value={trade.fees} /> · {nyStamp(new Date(trade.openedAt))} NY{trade.closedAt ? ` to ${nyStamp(new Date(trade.closedAt))}` : ""}</p>
      </section>
      {trade.notes ? <p>{trade.notes}</p> : null}
      {trade.legs.length > 0 ? (
        <section className="section">
          <h2>Executions</h2>
          {trade.legs.map((leg) => (
            <p key={`${leg.externalId}-${leg.filledAt}-${leg.side}`} className="muted">
              {leg.side} {formatShares(leg.quantity)} @ {formatPx(leg.price)} · {nyStamp(new Date(leg.filledAt))} NY
            </p>
          ))}
        </section>
      ) : null}
      <section className="section">
        <h2>Screenshots</h2>
        <div className="shots">
          {shots.map((shot) => (
            <figure key={shot} style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/screenshots/${shot}`} alt="Chart attached to this trade" />
              <form method="post" action={`/api/screenshots/${shot}/delete`}>
                <input type="hidden" name="tradeId" value={trade.id} />
                <button className="button ghost" type="submit">Remove</button>
              </form>
            </figure>
          ))}
        </div>
        <form method="post" action="/api/screenshots" encType="multipart/form-data" className="row">
          <input type="hidden" name="tradeId" value={trade.id} />
          <label className="file button ghost">
            Add screenshot
            <input type="file" name="file" accept="image/jpeg,image/png,image/webp" capture="environment" />
          </label>
          <button className="button" type="submit">Upload</button>
        </form>
      </section>
      <section className="section">
        <h2>Edit</h2>
        <TradeForm action={`/api/trades/${trade.id}`} trade={trade} />
      </section>
      <form method="post" action={`/api/trades/${trade.id}/delete`}>
        <button className="button danger" type="submit">Delete trade</button>
      </form>
    </>
  );
}
