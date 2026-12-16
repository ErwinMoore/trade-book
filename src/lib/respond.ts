import { json, redirectTo, safeMessage, UserError } from "./auth";
import { ParseError } from "./csv";

export function wantsJson(request: Request, form?: FormData): boolean {
  if (form?.get("response") === "json") return true;
  return request.headers.get("accept")?.includes("application/json") ?? false;
}

export async function respond(
  request: Request,
  back: string,
  jsonMode: boolean,
  fn: () => Promise<Response>,
): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    const message = error instanceof UserError || error instanceof ParseError ? error.message : null;
    if (message) {
      if (jsonMode) return json({ error: message }, 400);
      const url = new URL(back, request.url);
      url.searchParams.set("error", message.slice(0, 300));
      return redirectTo(request, `${url.pathname}${url.search}`);
    }
    console.error("trade-book", safeMessage(error));
    if (jsonMode) return json({ error: "Something went wrong." }, 500);
    const url = new URL(back, request.url);
    url.searchParams.set("error", "Something went wrong.");
    return redirectTo(request, `${url.pathname}${url.search}`);
  }
}
