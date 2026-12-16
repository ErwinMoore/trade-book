import { importBundledHistory } from "../src/lib/repository.ts";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim() ?? "";
  if (!url) {
    console.log("history import: no DATABASE_URL, skipping");
    return;
  }
  await importBundledHistory("production");
  await importBundledHistory("preview");
  console.log("history import: done");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "history import failed";
  console.error(message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted"));
  process.exit(1);
});
