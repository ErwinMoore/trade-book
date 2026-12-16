import { scoreTotal } from "../lib/money";
import type { Scorecard } from "../lib/types";

export function ScoreChart({ cards }: { cards: Scorecard[] }) {
  const rows = [...cards].sort((a, b) => a.weekEnding.localeCompare(b.weekEnding)).map((card) => ({
    week: card.weekEnding,
    total: scoreTotal(card),
    kind: card.kind,
  }));
  if (rows.length === 0) return <p className="lede">No scores yet.</p>;
  const width = 640;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 32;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const y = (total: number) => padT + innerH - (total / 60) * innerH;
  const x = (index: number) => (rows.length === 1 ? padL + innerW / 2 : padL + (index / (rows.length - 1)) * innerW);
  const goalY = y(45);
  return (
    <svg className="score-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Weekly scores out of 60, with the goal at 45">
      <line className="goal-line" x1={padL} x2={width - padR} y1={goalY} y2={goalY} />
      <text x={padL + 4} y={goalY - 6}>45 goal</text>
      {rows.length > 1 ? <polyline className="score-line" points={rows.map((row, index) => `${x(index)},${y(row.total)}`).join(" ")} /> : null}
      {rows.map((row, index) => (
        <g key={row.week}>
          <circle className={row.kind === "baseline" ? "dot baseline" : "dot"} cx={x(index)} cy={y(row.total)} r="5" />
          <text x={x(index)} y={height - 10} textAnchor="middle">{row.week.slice(5)}</text>
        </g>
      ))}
    </svg>
  );
}
