import { dataStage, guardRead, guardWrite, json, redirectTo } from "../../../lib/auth";
import { filtersFrom } from "../../../lib/filters";
import { draftFromForm } from "../../../lib/manual";
import { DISPLAY_CONTRACT, presentTrade } from "../../../lib/present";
import { createManual, listTrades, screenshotIds } from "../../../lib/repository";
import { applyFilters } from "../../../lib/stats";
import { respond, wantsJson } from "../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await guardRead(request);
  if (identity instanceof Response) return identity;
  const stage = dataStage(identity);
  const trades = applyFilters(await listTrades(stage), filtersFrom(Object.fromEntries(new URL(request.url).searchParams)));
  const shots = await screenshotIds(stage);
  return json({
    timezone: "America/New_York",
    display: DISPLAY_CONTRACT,
    trades: trades.map((trade) => presentTrade(trade, shots.get(trade.id) ?? [])),
  });
}

export async function POST(request: Request) {
  const form = await request.formData();
  const jsonMode = wantsJson(request, form);
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, "/trades/new", jsonMode, async () => {
    const id = await createManual(dataStage(identity), draftFromForm(form));
    if (jsonMode) return json({ id });
    return redirectTo(request, `/trades/${id}`);
  });
}
