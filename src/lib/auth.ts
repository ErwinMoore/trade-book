import { getIdentity, requireIdentity, type VerifiedIdentity } from "../../cursor/identity";
import { UserError } from "./errors";
import type { DataStage } from "./types";

export { UserError };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function sameOrigin(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return json({ error: "Cross-site request refused." }, 403);
  const origin = request.headers.get("origin");
  if (origin == null || origin === "null") {
    return json({ error: "This request needs to come from Trade Book." }, 403);
  }
  return null;
}

export async function guardRead(request: Request): Promise<VerifiedIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return identity;
}

export async function guardWrite(request: Request): Promise<VerifiedIdentity | Response> {
  const blocked = sameOrigin(request);
  if (blocked) return blocked;
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind !== "person") {
    return json({ error: "A coaching key can read the book, not change it." }, 403);
  }
  return identity;
}

export function dataStage(identity: VerifiedIdentity): DataStage {
  return identity.stage === "preview" ? "preview" : "production";
}

export async function pageViewer(): Promise<VerifiedIdentity | null> {
  const { headers } = await import("next/headers");
  const identity = await getIdentity(await headers());
  if (!identity.verified) return null;
  return identity;
}

export function viewerLabel(identity: VerifiedIdentity): string {
  if (identity.kind === "key") return identity.name ? `Key · ${identity.name}` : "API key";
  return identity.name || "Signed in";
}

export function redirectTo(request: Request, path: string): Response {
  return Response.redirect(new URL(path, request.url), 303);
}

export function safeMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : "error";
  return text.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted");
}
