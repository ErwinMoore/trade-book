import { Flash } from "../../../components/ui";
import { TradeForm } from "../../../components/trade-form";

export default async function NewTradePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const error = sp.error;
  return (
    <>
      <Flash error={typeof error === "string" ? error : undefined} />
      <h1>Add a trade</h1>
      <p className="lede">Times are New York time, even if your phone is set somewhere else. Leave the exit blank if it is still open.</p>
      <TradeForm action="/api/trades" />
    </>
  );
}
