"use client";

import { useState } from "react";
import { Money } from "./ui";

const SOURCES = [
  { id: "webull-paper", label: "Webull paper", account: "paper", sample: "webull-orders.csv" },
  { id: "webull", label: "Webull", account: "real", sample: "webull-orders.csv" },
  { id: "moomoo", label: "moomoo", account: "real", sample: "moomoo-history.csv" },
  { id: "lightspeed", label: "Lightspeed", account: "real", sample: "lightspeed-blotter.csv" },
  { id: "tradervue", label: "Tradervue", account: "real", sample: "tradervue-trades.csv" },
  { id: "generic", label: "Generic CSV", account: "paper", sample: "generic-fills.csv" },
] as const;

type Mapping = Record<string, string>;
type PreviewTrade = {
  symbol: string;
  side: string;
  status: string;
  quantity: number;
  netPnl: number | null;
  openedAtNewYork: string;
};
type Preview = {
  needsMapping?: boolean;
  headers?: string[];
  suggested?: Mapping;
  skipped?: Array<{ row: number; reason: string }>;
  skippedCount?: number;
  warnings?: string[];
  duplicates?: number;
  created?: PreviewTrade[];
  updated?: PreviewTrade[];
  error?: string;
};

const MAP_FIELDS: Array<{ key: string; label: string }> = [
  { key: "symbol", label: "Symbol" },
  { key: "side", label: "Side" },
  { key: "quantity", label: "Quantity" },
  { key: "price", label: "Price" },
  { key: "datetime", label: "Date and time" },
  { key: "date", label: "Date" },
  { key: "time", label: "Time" },
  { key: "fee", label: "Fee" },
  { key: "orderId", label: "Order id" },
];

export function ImportWizard() {
  const [broker, setBroker] = useState<(typeof SOURCES)[number]["id"]>("webull-paper");
  const [accountType, setAccountType] = useState<"real" | "paper">("paper");
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function chooseBroker(id: (typeof SOURCES)[number]["id"]) {
    const source = SOURCES.find((item) => item.id === id)!;
    setBroker(id);
    setAccountType(source.account);
    setPreview(null);
    setConfirmed(false);
  }

  async function loadSample(name: string) {
    const response = await fetch(`/samples/${name}`);
    const blob = await response.blob();
    setFile(new File([blob], name, { type: "text/csv" }));
    setPreview(null);
    setConfirmed(false);
  }

  function body(commit: boolean): FormData {
    const form = new FormData();
    form.set("broker", broker);
    form.set("accountType", accountType);
    form.set("response", "json");
    form.set("commit", commit ? "1" : "0");
    if (file) form.set("file", file);
    for (const field of MAP_FIELDS) form.set(`mapping_${field.key}`, mapping[field.key] ?? "");
    return form;
  }

  async function run(commit: boolean, mappingConfirmed = confirmed) {
    setBusy(true);
    setError("");
    try {
      const form = body(commit);
      if (mappingConfirmed || broker !== "generic") form.set("mappingConfirmed", "1");
      const response = await fetch("/api/import", {
        method: "POST",
        body: form,
        headers: { accept: "application/json" },
      });
      const data = (await response.json()) as Preview & { redirect?: string };
      if (!response.ok) {
        setError(data.error ?? "Import failed.");
        return;
      }
      if (data.redirect) {
        window.location.assign(data.redirect);
        return;
      }
      if (data.needsMapping && data.suggested) {
        setMapping((current) => ({ ...data.suggested, ...current }));
        setConfirmed(false);
      }
      setPreview(data);
    } catch {
      setError("Import failed.");
    } finally {
      setBusy(false);
    }
  }

  const source = SOURCES.find((item) => item.id === broker)!;
  return (
    <div className="section">
      <div className="check-grid">
        {SOURCES.map((item) => (
          <label className="check" key={item.id}>
            <input type="radio" name="broker-ui" checked={broker === item.id} onChange={() => chooseBroker(item.id)} />
            {item.label}
          </label>
        ))}
      </div>
      <fieldset className="field" style={{ marginTop: 12 }}>
        <span>Account for this file</span>
        <div className="row">
          <label className="check">
            <input type="radio" name="account-ui" checked={accountType === "paper"} onChange={() => setAccountType("paper")} />
            Paper
          </label>
          <label className="check">
            <input type="radio" name="account-ui" checked={accountType === "real"} onChange={() => setAccountType("real")} />
            Real money
          </label>
        </div>
      </fieldset>
      <p className="lede">
        {broker === "webull-paper"
          ? "Webull paper imports start as paper. Switch this if the file is a real-money account."
          : "Switch the account if this file is paper."}
      </p>
      <div className="row">
        <label className="file button ghost">
          Choose CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setConfirmed(false);
            }}
          />
        </label>
        <button className="button ghost" type="button" onClick={() => loadSample(source.sample)}>
          Use sample file
        </button>
        <button className="button" type="button" disabled={!file || busy} onClick={() => run(false)}>
          {busy ? "Reading…" : "Preview"}
        </button>
      </div>
      {file ? <p className="muted">{file.name}</p> : null}
      {error ? <p className="flash bad">{error}</p> : null}
      {preview?.needsMapping && preview.headers ? (
        <div className="filters" style={{ marginTop: 12 }}>
          <p className="lede">Match each column. Symbol, quantity, price, and a date or a timestamp are required.</p>
          {MAP_FIELDS.map((field) => (
            <label className="field" key={field.key}>
              <span>{field.label}</span>
              <select
                value={mapping[field.key] ?? ""}
                onChange={(event) => setMapping((current) => ({ ...current, [field.key]: event.target.value }))}
              >
                <option value="">Skip</option>
                {preview.headers!.map((header) => (
                  <option key={header} value={header}>{header}</option>
                ))}
              </select>
            </label>
          ))}
          <button
            className="button"
            type="button"
            onClick={() => {
              setConfirmed(true);
              void run(false, true);
            }}
          >
            Preview with this mapping
          </button>
        </div>
      ) : null}
      {preview && !preview.needsMapping ? (
        <div className="section">
          {(preview.warnings ?? []).map((warning) => <p className="lede" key={warning}>{warning}</p>)}
          <p className="lede">
            {preview.created?.length === 1 ? "1 new round trip" : `${preview.created?.length ?? 0} new round trips`}, {preview.updated?.length ?? 0} updated, {preview.duplicates ?? 0} duplicate fills skipped
            {preview.skippedCount ? `, ${preview.skippedCount} rows skipped` : ""}.
          </p>
          {(preview.created ?? []).concat(preview.updated ?? []).map((trade, index) => (
            <div className="card" key={`${trade.symbol}-${trade.openedAtNewYork}-${index}`}>
              <div className="card-top">
                <strong className="sym">{trade.symbol}</strong>
                <span className="pill">{trade.side}</span>
                <span className="pill">{trade.status}</span>
              </div>
              <div className="card-mid">
                <span className="muted">{trade.openedAtNewYork} NY · {trade.quantity} shares</span>
                {trade.netPnl == null ? <span className="muted">Open</span> : <Money value={trade.netPnl} />}
              </div>
            </div>
          ))}
          {(preview.skipped ?? []).map((row) => (
            <p className="muted" key={`${row.row}-${row.reason}`}>Row {row.row || "—"}: {row.reason}</p>
          ))}
          <button className="button" type="button" disabled={busy} onClick={() => run(true)}>
            Import these trades
          </button>
        </div>
      ) : null}
    </div>
  );
}
