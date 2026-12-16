import { dataStage, guardRead, json } from "../../../lib/auth";
import { DISPLAY_CONTRACT, presentScorecard, presentTrade } from "../../../lib/present";
import { ensureSeed, listChecks, listScorecards, listTrades, screenshotIds } from "../../../lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await guardRead(request);
  if (identity instanceof Response) return identity;
  const stage = dataStage(identity);
  await ensureSeed(stage);
  const [trades, checks, scorecards, shots] = await Promise.all([
    listTrades(stage),
    listChecks(stage),
    listScorecards(stage),
    screenshotIds(stage),
  ]);
  const body = {
    exportedAt: new Date().toISOString(),
    timezone: "America/New_York",
    display: DISPLAY_CONTRACT,
    trades: trades.map((trade) => presentTrade(trade, shots.get(trade.id) ?? [])),
    dailyChecks: checks,
    scorecards: scorecards.map(presentScorecard),
  };
  const response = json(body, 200);
  response.headers.set("content-disposition", 'attachment; filename="trade-book.json"');
  return response;
}
