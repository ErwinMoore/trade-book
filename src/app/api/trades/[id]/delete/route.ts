import { dataStage, guardWrite, redirectTo } from "../../../../../lib/auth";
import { deleteTrade } from "../../../../../lib/repository";
import { respond, wantsJson } from "../../../../../lib/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const identity = await guardWrite(request);
  if (identity instanceof Response) return identity;
  return respond(request, "/trades", wantsJson(request), async () => {
    await deleteTrade(dataStage(identity), id);
    return redirectTo(request, "/trades?deleted=1");
  });
}
