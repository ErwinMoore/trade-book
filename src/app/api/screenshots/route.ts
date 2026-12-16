import { dataStage, guardWrite, redirectTo } from "../../../lib/auth";
import { UserError } from "../../../lib/errors";
import { addScreenshot } from "../../../lib/repository";
import { respond, wantsJson } from "../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const tradeId = String(form.get("tradeId") ?? "");
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, `/trades/${tradeId}`, wantsJson(request, form), async () => {
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Choose a screenshot.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await addScreenshot(dataStage(identity), tradeId, bytes);
    return redirectTo(request, `/trades/${tradeId}?saved=1`);
  });
}
