"use client";

import { useState } from "react";
import { resultMultiple, riskPhrase, stopOnWrongSide } from "../lib/money";
import { nyInputValue } from "../lib/time";
import { MISTAKE_OPTIONS, SETUP_OPTIONS, type JournalTrade } from "../lib/types";

export function TradeForm({ action, trade }: { action: string; trade?: JournalTrade }) {
  const [side, setSide] = useState(trade?.side ?? "long");
  const [entry, setEntry] = useState(trade?.averageEntry != null ? String(trade.averageEntry) : "");
  const [exit, setExit] = useState(trade?.averageExit != null ? String(trade.averageExit) : "");
  const [qty, setQty] = useState(trade ? String(trade.quantity) : "");
  const [fees, setFees] = useState(trade ? String(trade.fees) : "0");
  const [stop, setStop] = useState(trade?.plannedStop != null ? String(trade.plannedStop) : "");
  const entryN = Number(entry);
  const exitN = exit === "" ? null : Number(exit);
  const qtyN = Number(qty);
  const feeN = Number(fees || 0);
  const stopN = stop === "" ? null : Number(stop);
  const closed = exitN != null && Number.isFinite(exitN);
  const gross = closed && Number.isFinite(entryN) && Number.isFinite(qtyN)
    ? side === "long"
      ? (exitN - entryN) * qtyN
      : (entryN - exitN) * qtyN
    : null;
  const net = gross == null || !Number.isFinite(feeN) ? null : gross - feeN;
  const phrase = riskPhrase(resultMultiple(net, entryN, stopN, qtyN));
  const wrong = Number.isFinite(entryN) && stopOnWrongSide(side, entryN, stopN);
  return (
    <form method="post" action={action} className="filters">
      {trade?.averageEntry == null && trade ? <input type="hidden" name="pricesOptional" value="1" /> : null}
      <label className="field">
        <span>Symbol</span>
        <input name="symbol" required defaultValue={trade?.symbol ?? ""} autoCapitalize="characters" />
      </label>
      <fieldset className="field">
        <span>Side</span>
        <div className="row">
          <label className="check"><input type="radio" name="side" value="long" checked={side === "long"} onChange={() => setSide("long")} /> Long</label>
          <label className="check"><input type="radio" name="side" value="short" checked={side === "short"} onChange={() => setSide("short")} /> Short</label>
          {trade?.side === "unspecified" ? <label className="check"><input type="radio" name="side" value="unspecified" checked={side === "unspecified"} onChange={() => setSide("unspecified")} /> Not in the file</label> : null}
        </div>
      </fieldset>
      <fieldset className="field">
        <span>Account</span>
        <div className="row">
          <label className="check"><input type="radio" name="accountType" value="paper" defaultChecked={(trade?.accountType ?? "paper") === "paper"} /> Paper</label>
          <label className="check"><input type="radio" name="accountType" value="real" defaultChecked={trade?.accountType === "real"} /> Real money</label>
        </div>
      </fieldset>
      <label className="field">
        <span>Shares</span>
        <input name="quantity" inputMode="decimal" required value={qty} onChange={(event) => setQty(event.target.value)} />
      </label>
      <label className="field">
        <span>Entry price</span>
        <input name="averageEntry" inputMode="decimal" required={trade?.averageEntry != null || !trade} value={entry} onChange={(event) => setEntry(event.target.value)} />
      </label>
      <label className="field">
        <span>Exit price</span>
        <input name="averageExit" inputMode="decimal" value={exit} onChange={(event) => setExit(event.target.value)} placeholder="Blank if still open" />
      </label>
      <label className="field">
        <span>Fees</span>
        <input name="fees" inputMode="decimal" value={fees} onChange={(event) => setFees(event.target.value)} />
      </label>
      <label className="field">
        <span>Entry, New York time</span>
        <input name="openedAt" type="datetime-local" required defaultValue={trade ? nyInputValue(new Date(trade.openedAt)) : ""} />
      </label>
      <label className="field">
        <span>Exit, New York time</span>
        <input name="closedAt" type="datetime-local" defaultValue={trade?.closedAt ? nyInputValue(new Date(trade.closedAt)) : ""} />
      </label>
      <label className="field">
        <span>Planned stop</span>
        <input name="plannedStop" inputMode="decimal" value={stop} onChange={(event) => setStop(event.target.value)} placeholder="Price" />
      </label>
      <p className="lede">
        {phrase ?? "Add a planned stop to see the result as a multiple of your risk."}
        {wrong ? " That stop is on the wrong side of the entry. The distance is still used." : ""}
      </p>
      <label className="field">
        <span>Setup</span>
        <select name="setup" defaultValue={trade?.setup ?? ""}>
          <option value="">No setup tag</option>
          {SETUP_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <fieldset className="field">
        <span>Mistakes</span>
        <div className="check-grid">
          {MISTAKE_OPTIONS.map((item) => (
            <label className="check" key={item.id}>
              <input type="checkbox" name="mistake" value={item.id} defaultChecked={trade?.mistakes.includes(item.id)} />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field" style={{ gridColumn: "1 / -1" }}>
        <span>Notes</span>
        <textarea name="notes" defaultValue={trade?.notes ?? ""} maxLength={8000} />
      </label>
      <button className="button" type="submit">{trade ? "Save trade" : "Add trade"}</button>
    </form>
  );
}
