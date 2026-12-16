import { dataStage, guardWrite, redirectTo } from "../../../lib/auth";
import { clearSample, restoreSample } from "../../../lib/repository";
import { respond, wantsJson } from "../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await request.formData();
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, "/", wantsJson(request, form), async () => {
    const stage = dataStage(identity);
    if (form.get("intent") === "restore") {
      await restoreSample(stage);
      return redirectTo(request, "/?restored=1");
    }
    await clearSample(stage);
    return redirectTo(request, "/?cleared=1");
  });
}
