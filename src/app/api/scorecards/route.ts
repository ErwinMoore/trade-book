import { dataStage, guardWrite, redirectTo } from "../../../lib/auth";
import { UserError } from "../../../lib/errors";
import { saveScorecard } from "../../../lib/repository";
import { respond, wantsJson } from "../../../lib/respond";
import { isFriday } from "../../../lib/time";
import { SCORE_FIELDS, type ScoreField } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const week = String(form.get("weekEnding") ?? "");
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, `/scorecard?week=${week}`, wantsJson(request, form), async () => {
    if (!isFriday(week)) throw new UserError("A scorecard week ends on Friday.");
    const scores = {} as Record<ScoreField, number>;
    for (const field of SCORE_FIELDS) {
      const value = Number(form.get(field.id));
      if (!Number.isInteger(value) || value < 1 || value > 10) {
        throw new UserError(`${field.label} is a score from 1 to 10.`);
      }
      scores[field.id] = value;
    }
    await saveScorecard(dataStage(identity), { weekEnding: week, ...scores });
    return redirectTo(request, `/scorecard?week=${week}&saved=1`);
  });
}
