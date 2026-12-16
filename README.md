# Trade Book

A personal journal for a small-cap momentum day trader, in the style of Tradervue. It imports broker fills, groups them into round trips, and keeps the stats, calendar, daily rules, and weekly scorecard in New York time. It is built mobile-first with a dark theme, so it works on a phone and on a desktop browser.

The published copy runs as a private Grok Build app, and only the signed-in owner can open it. The app does not have its own login. Trades live in the app's Postgres database, so they survive a refresh and a phone restart.

This repository is a public copy of the code. The owner's real trade history is **not** included (see [About this public copy](#about-this-public-copy)).

## Run it locally

```bash
npm install
npm test
npm run dev
```

Locally there is no Cursor sign-in header, so the pages use a simulated viewer and a file database in `.pglite/`. That viewer is not a real person. The published app uses its own Postgres database and the real sign-in header.

`npm run build` builds the app, applies `migrations/`, and, when `DATABASE_URL` is set, loads a bundled trade history from `data/tradervue_trades.csv` and `data/fills.csv` if those files are present. That load is idempotent. Those files are optional and are not part of this public copy, so the build simply skips that step.

To use your own Postgres database instead of the local file database, set `DATABASE_URL` (see `.env.example`).

## What's in the book

- **Import.** Webull desktop order history, moomoo History, the Lightspeed blotter, a Tradervue trades CSV, or a generic CSV with a column mapping. Manual add and edit too.
- **Round trips.** Buys and sells on the same symbol, in the same account, count as one trade until the position is flat. A fill that crosses flat is split. Importing the same fill again does not create a second trade.
- **Journal fields.** Real money or paper, a planned stop, a setup tag, mistake tags, notes, and screenshots.
- **Book.** Net P&L, win rate, average win, average loss, profit factor, expectancy, largest win, largest loss, and fees. Filters for account, dates, setup, symbol, and mistake. Breakdowns by setup, time of day, price, and mistake.
- **Calendar.** Month, week, and day. P&L uses the New York day of the entry.
- **Scorecard.** Six scores from 1 to 10, out of 60. The goal is 45. Floors: discipline 8, risk control 9, consistency 7, patience 7, coachability 7, skill 6.
- **Daily rules.** Five checks per trading day. Days that keep every rule are separated from days that miss one.

Dollar P&L uses a green circle for a gain and a red circle for a loss. Nothing else gets those marks. A result against the planned stop is written as "2x your risk" or "lost 1.9x your risk", never as R.

## Sample data

The first open loads sample trades, two sample checklists weeks, a sample score for the week ending Dec 4, 2026, and a baseline score for the week ending Dec 11, 2026.

**Clear sample trades** removes the sample trades, sample checklists, and the sample score. It leaves the baseline and anything you imported or typed. **Load sample trades** puts the sample rows back without overwriting a week you have since edited.

## CSV formats

Sample files are in `public/samples/`. They are synthetic. The columns follow published export layouts, not a live account.

| File | Source | What the parser expects |
| --- | --- | --- |
| `webull-orders.csv` | Webull desktop **Export Orders** | `Name, Symbol, Side, Status, Filled, Total Qty, Price, Avg Price, Time-in-Force, Placed Time, Filled Time` |
| `moomoo-history.csv` | moomoo desktop **Accounts → History → Export** | `Side, Symbol, Fill Qty, Fill Price, Fill Time`, plus fee columns. A later row with an empty symbol is another fill of the order above it. |
| `lightspeed-blotter.csv` | Lightspeed website **Reports → Blotter → CSV** | The blotter header, including `Buy/Sell`, `Qty`, `Price`, `Trade Number`, `Principal Amount`, `NET Amount`, and `Raw Exec. Time`. |
| `tradervue-trades.csv` | Tradervue **Trades → Download CSV** | One completed trade per row: `Symbol, Side, Entry Price, Exit Price, Volume, Open Datetime, Close Datetime`. `L` is long and `S` is short. |
| `generic-fills.csv` | Anything else | You map symbol, side, quantity, price, and a date or timestamp. |

### Assumptions

- **Webull** prices may start with `@`. `Filled` is the quantity that counts. `Avg Price` is the fill price. `Filled Time` is the execution, including an `EST` or `EDT` suffix. Cancelled and unfilled rows are skipped. A cancel after a partial fill keeps the filled part. The file has no fees, so fees start at 0. There is no paper flag in the file: choose **Webull paper** (paper is the default) or **Webull**, and you can switch the account before import and again on the trade.
- **moomoo** `ET` means New York time, including daylight saving. `Total` is the fee when that cell is filled; otherwise the fee columns are added. A non-USD row is skipped.
- **Lightspeed** `Raw Exec. Time` has no zone and is read as New York time. Fees are the absolute gap between `NET Amount` and `Principal Amount`. `Long Buy` and `Buy to Cover` are buys. `Long Sell` and `Short Sale` are sells. Rows are grouped per account number. The account defaults to real money until you switch it.
- **Tradervue prices.** A trades export with entry price, exit price, and open and close times becomes an entry fill and an exit fill. Times with no zone are read as New York time. Commission is the fee. Notes are copied. A tag is applied when it matches a setup or a mistake by name; other tags are kept on the note.
- **Tradervue summaries.** A file whose columns are `Date, Symbol, Volume, Executions, PnL, Status, Shared, Notes, Tags` is one trade per row. There is no entry or exit price, so the result is the PnL column and the time of day is left blank. A tag of `real money` is a real-money account. A tag of `sim`, `simulation`, `simulated`, or `paper` is paper. An untagged row before Nov 18, 2026 is paper, and an untagged row on or after that date is real money. The original tags and notes are kept. Importing the same file again updates those rows in place.
- **Webull fills.** A file with `filled_time_et, symbol, side, qty, price, fee, order_type, combo_type, order_id` is real money. Fills are grouped into round trips and deduped by `order_id`. When a round trip matches a Tradervue summary on the same New York day, symbol, execution count, and volume, the prices are attached to that summary instead of creating a second trade.
- **Generic** dates without a time are stored at 12:00 New York. A negative quantity is a sell when the side column is empty. `TransFee` and `ECNFee` are added to the fee column when those headers exist. A negative fee is a rebate.
- **Dedup** matches broker, account, symbol, side, quantity, price, and fill time to the second. Lightspeed also uses `Trade Number`. A hand-typed trade is not matched to a later CSV of the same prints. If you edit the prices on an imported trade, a later file will not rewrite those prices.
- **Options, non-USD rows, and empty cancels** are skipped and listed in the preview.
- **P&L** is computed from the fills when the position is flat: sell proceeds minus buy cost minus fees. That is the same formula for longs and shorts. Open trades stay out of the totals.

## API

Both routes require the Cursor sign-in, or an API key the app owner has granted. A key can read. It cannot change the book.

- `GET /api/trades` returns the trades. Query params: `account` (`real` or `paper`), `from`, `to` (`YYYY-MM-DD`, New York entry day), `setup`, `symbol`, `mistake`, `sample` (`hide` or `only`).
- `GET /api/export` downloads the trades, daily checklists, and scorecards as JSON.

Each trade includes `resultPhrase` already worded ("2.3x your risk"). The payload also repeats the display rules: green and red circles only on dollar P&L, New York time, and no R abbreviation.

Screenshot bytes are not in the JSON. Each trade lists `screenshots[].path`, which needs the same sign-in.

Preview hosts and the live app do not share rows.

## Not supported

- Live broker connections, options, futures, forex, or crypto
- Webull fees, because the order export does not include them
- Tradervue screenshots, MFE, MAE, or initial risk as a stop price
- Matching a hand-typed trade to a later CSV of the same prints
- Rewriting an imported trade after you edit its prices
- Mark-to-market on a position that is still open
- Checking "position at most half the account" against account equity. That rule is a checklist you mark, not a calculation.

## About this public copy

The private version of Trade Book was loaded with the owner's real Tradervue history and Webull fills. Those files (`data/`), any database files, and any secrets are left out of this repository. The history-import test uses small synthetic files in `tests/fixtures/` instead. The CSV files in `public/samples/` and the sample trades the app loads on first open are synthetic demo data.

## How it was built

Trade Book was designed by Erwin Moore and built on Dec 14, 2026 by a Grok Build cloud agent from his written brief. Erwin did not hand-write the code. He wrote the requirements (broker CSV import, round-trip grouping, stats, calendar, scorecard, daily rules, and his display preferences such as New York time and writing results as multiples of risk), tried the app on his iPhone and laptop, and asked for changes, such as loading his trade history, which the agent then made.
