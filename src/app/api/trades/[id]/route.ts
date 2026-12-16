import { dataStage, guardWrite, redirectTo } from "../../../../lib/auth";
import { draftFromForm } from "../../../../lib/manual";
import { updateManual } from "../../../../lib/repository";
import { respond, wantsJson } from "../../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const form = await request.formData();
  const jsonMode = wantsJson(request, form);
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, `/trades/${id}`, jsonMode, async () => {
    await updateManual(dataStage(identity), id, draftFromForm(form));
    return redirectTo(request, `/trades/${id}?saved=1`);
  });
}
