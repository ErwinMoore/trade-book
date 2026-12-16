"use client";

import { useState } from "react";
import { SCORE_FIELDS, SCORE_GOAL, type Scorecard } from "../lib/types";

export function ScoreForm({ week, card }: { week: string; card?: Scorecard }) {
  const initial = Object.fromEntries(SCORE_FIELDS.map((field) => [field.id, card ? String(card[field.id]) : ""])) as Record<string, string>;
  const [scores, setScores] = useState(initial);
  const total = SCORE_FIELDS.reduce((sum, field) => sum + (Number(scores[field.id]) || 0), 0);
  return (
    <form method="post" action="/api/scorecards" className="filters">
      <input type="hidden" name="weekEnding" value={week} />
      <p className="total-line">{total}<span className="muted"> / 60</span></p>
      <p className="lede">Goal is {SCORE_GOAL} out of 60. Each score is 1 to 10.</p>
      {SCORE_FIELDS.map((field) => {
        const value = Number(scores[field.id]) || 0;
        return (
          <label className="field" key={field.id}>
            <span>
              {field.label} · floor {field.floor}
              {value >= 1 && value < field.floor ? <span className="under"> · below the floor</span> : null}
            </span>
            <input
              name={field.id}
              type="number"
              min={1}
              max={10}
              step={1}
              required
              value={scores[field.id]}
              onChange={(event) => setScores((current) => ({ ...current, [field.id]: event.target.value }))}
            />
          </label>
        );
      })}
      <button className="button" type="submit">Save week</button>
    </form>
  );
}
