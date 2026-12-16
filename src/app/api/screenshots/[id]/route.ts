import { dataStage, guardRead } from "../../../../lib/auth";
import { readScreenshot } from "../../../../lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const identity = await guardRead(request);
  if (identity instanceof Response) return identity;
  const { id } = await context.params;
  const image = await readScreenshot(dataStage(identity), id);
  if (!image) return new Response("Not found", { status: 404 });
  const body = Uint8Array.from(image.bytes);
  return new Response(body, {
    headers: {
      "content-type": image.contentType,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}
