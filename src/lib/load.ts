import { dataStage, pageViewer, viewerLabel } from "./auth";
import { ensureSeed, listChecks, listScorecards, listTrades, screenshotIds } from "./repository";

export async function loadBook() {
  const viewer = await pageViewer();
  if (!viewer) return null;
  const stage = dataStage(viewer);
  await ensureSeed(stage);
  const [trades, checks, scorecards, shots] = await Promise.all([
    listTrades(stage),
    listChecks(stage),
    listScorecards(stage),
    screenshotIds(stage),
  ]);
  return { viewer, label: viewerLabel(viewer), stage, trades, checks, scorecards, shots };
}
