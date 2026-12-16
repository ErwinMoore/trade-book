import { dataStage, guardWrite, redirectTo } from "../../../lib/auth";
import { UserError } from "../../../lib/errors";
import { saveCheck } from "../../../lib/repository";
import { respond, wantsJson } from "../../../lib/respond";
import { parseIsoDate } from "../../../lib/time";
import { RULES, type RuleId } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function flag(form: FormData, name: string): boolean {
  const values = form.getAll(name).map(String);
  return values[values.length - 1] === "1";
}

export async function POST(request: Request) {
  const form = await request.formData();
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  const day = String(form.get("tradingDay") ?? "");
  return respond(request, `/rules?day=${day}`, wantsJson(request, form), async () => {
    if (!parseIsoDate(day)) throw new UserError("Choose a trading day.");
    const values = Object.fromEntries(RULES.map((rule) => [rule.id, flag(form, rule.id)])) as Record<RuleId, boolean>;
    await saveCheck(dataStage(identity), day, values);
    return redirectTo(request, `/rules?day=${day}&saved=1`);
  });
}
