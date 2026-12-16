import { dataStage, guardWrite, redirectTo } from "../../../../../lib/auth";
import { deleteScreenshot } from "../../../../../lib/repository";
import { respond, wantsJson } from "../../../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const form = await request.formData();
  const tradeId = String(form.get("tradeId") ?? "");
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  return respond(request, `/trades/${tradeId}`, wantsJson(request, form), async () => {
    await deleteScreenshot(dataStage(identity), id);
    return redirectTo(request, `/trades/${tradeId}?saved=1`);
  });
}
