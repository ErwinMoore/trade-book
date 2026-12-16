import { ImportWizard } from "../../components/import-wizard";

export default function ImportPage() {
  return (
    <>
      <h1>Import</h1>
      <p className="lede">
        Webull desktop order history, moomoo History, the Lightspeed blotter, a Tradervue trades export, or any CSV once you map the columns.
        Fills on the same symbol stay one trade until you are flat. The same fill is not imported twice.
      </p>
      <ImportWizard />
      <section className="section">
        <h2>Sample files</h2>
        <p className="lede">These are synthetic files built from the documented columns for each broker, not a real account.</p>
        <div className="row">
          <a href="/samples/webull-orders.csv">Webull</a>
          <a href="/samples/moomoo-history.csv">moomoo</a>
          <a href="/samples/lightspeed-blotter.csv">Lightspeed</a>
          <a href="/samples/tradervue-trades.csv">Tradervue</a>
          <a href="/samples/generic-fills.csv">Generic</a>
        </div>
      </section>
    </>
  );
}
