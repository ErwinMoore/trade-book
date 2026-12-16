import { Flash } from "../../components/ui";
import { ScoreChart } from "../../components/score-chart";
import { ScoreForm } from "../../components/score-form";
import { loadBook } from "../../lib/load";
import { scoreTotal } from "../../lib/money";
import { addDays, nyDateString, weekEndingFriday } from "../../lib/time";
import { BASELINE_WEEK } from "../../lib/demo";
import { SCORE_FIELDS, SCORE_GOAL } from "../../lib/types";

function one(sp: Record<string, string | string[] | undefined>, key: string): string {
  const value = sp[key];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function ScorecardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const book = await loadBook();
  if (!book) return null;
  const sp = await searchParams;
  const current = weekEndingFriday(nyDateString(new Date())) ?? BASELINE_WEEK;
  const weeks = new Set<string>([BASELINE_WEEK, current]);
  let cursor = "2026-12-04";
  while (cursor <= current) {
    weeks.add(cursor);
    const next = addDays(cursor, 7);
    if (!next) break;
    cursor = next;
  }
  for (const card of book.scorecards) weeks.add(card.weekEnding);
  const ordered = [...weeks].sort();
  const requested = one(sp, "week");
  const week = ordered.includes(requested) ? requested : current;
  const card = book.scorecards.find((item) => item.weekEnding === week);
  const baseline = book.scorecards.find((item) => item.kind === "baseline");
  return (
    <>
      <Flash notice={one(sp, "saved") ? "Scorecard saved." : ""} error={typeof sp.error === "string" ? sp.error : undefined} />
      <h1>Weekly scorecard</h1>
      <p className="lede">Six scores, 1 to 10, out of 60. The goal is {SCORE_GOAL}. A week runs Monday through Sunday and is named by its Friday.</p>
      {baseline ? (
        <p className="lede">
          Your baseline, week ending Dec 11, 2026, is {scoreTotal(baseline)} out of 60
          {" "}(discipline {baseline.discipline}, risk control {baseline.riskControl}, consistency {baseline.consistency}, patience {baseline.patience}, coachability {baseline.coachability}, skill {baseline.skill}).
        </p>
      ) : null}
      <ScoreChart cards={book.scorecards} />
      <div className="presets">
        {ordered.map((item) => <a key={item} href={`/scorecard?week=${item}`}>{item.slice(5)}{item === BASELINE_WEEK ? " baseline" : ""}</a>)}
      </div>
      <section className="section">
        <h2>Week ending {week}</h2>
        {card ? <p className="lede">{card.kind === "baseline" ? "Baseline. " : card.kind === "demo" ? "Sample score. " : ""}{scoreTotal(card)} out of 60.</p> : <p className="lede">No score saved for this week yet.</p>}
        {card ? (
          <ul>
            {SCORE_FIELDS.map((field) => (
              <li key={field.id} className={card[field.id] < field.floor ? "under" : undefined}>
                {field.label} {card[field.id]} · floor {field.floor}
              </li>
            ))}
          </ul>
        ) : null}
        <ScoreForm week={week} card={card} />
      </section>
    </>
  );
}
