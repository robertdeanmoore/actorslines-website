import { Badge } from "../ui/Badge";
import Table from "../ui/Table";
import competitorData from "../../data/competitors.json";
import { computeFeatureCoveragePct, computeSixMonthGbp, type CompetitorRival } from "../../lib/competitorReview";

interface CompetitorDataset {
  last_reviewed_date: string;
  fx_rate_date: string;
  fx_usd_to_gbp: number;
  actors_lines: {
    name: string;
    pricing_model: string;
    single_6mo_gbp: number;
    unlimited_6mo_gbp: number;
    feature_count: number;
    platform: string;
  };
  rivals: CompetitorRival[];
}

const competitors = competitorData as CompetitorDataset;

export default function CompetitorComparisonTable() {
  const reviewedDate = new Date(`${competitors.last_reviewed_date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <section className="al-pricing-comparison" aria-labelledby="al-pricing-comparison-heading">
      <div className="al-pricing-comparison__header">
        <div>
          <Badge tone="neutral">OUR OWN VIEW</Badge>
          <p className="al-pricing-comparison__reviewed">Last reviewed on {reviewedDate}</p>
        </div>
        <h2 id="al-pricing-comparison-heading">How Actors Lines compares over 6 months</h2>
      </div>

      <Table caption="Six-month cost and feature comparison" label="Competitor pricing comparison">
        <thead>
          <tr>
            <th scope="col">App</th>
            <th scope="col">Pricing model</th>
            <th scope="col" className="al-num">6-month window cost</th>
            <th scope="col" className="al-num">Feature coverage</th>
            <th scope="col">Notes / Platform</th>
          </tr>
        </thead>
        <tbody>
          <tr className="al-pricing-table-row--highlight">
            <th scope="row">{competitors.actors_lines.name}</th>
            <td>{competitors.actors_lines.pricing_model}</td>
            <td className="al-num">
              £{competitors.actors_lines.single_6mo_gbp.toFixed(2)} Single / £
              {competitors.actors_lines.unlimited_6mo_gbp.toFixed(2)} Unlimited
            </td>
            <td className="al-num">100%</td>
            <td>{competitors.actors_lines.platform}</td>
          </tr>
          {competitors.rivals.map((rival) => {
            const gbpAmount = computeSixMonthGbp(rival, competitors.fx_usd_to_gbp);
            const coverage = computeFeatureCoveragePct(
              competitors.actors_lines.feature_count,
              rival.feature_count,
            );
            const sixMonthCost = rival.currency === "USD" && rival.six_month_native_amount !== null && gbpAmount !== null
              ? `$${rival.six_month_native_amount.toFixed(2)} USD (~£${gbpAmount.toFixed(2)}*)`
              : rival.six_month_cost_display;
            return (
              <tr key={rival.id}>
                <th scope="row">{rival.name}</th>
                <td>{rival.pricing_model}</td>
                <td className="al-num">{sixMonthCost}</td>
                <td className="al-num">{coverage}%†</td>
                <td>
                  {rival.notes ? `${rival.notes} ` : ""}
                  <span className="al-pricing-comparison__platform">{rival.platform}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      <aside className="al-pricing-footnotes" aria-label="Comparison notes">
        <p>† Feature coverage compares our listed feature count with the competitor’s listed feature count; it does not rate feature quality.</p>
        <p>* USD amounts converted using the USD–GBP rate recorded on {competitors.fx_rate_date}.</p>
      </aside>
    </section>
  );
}
