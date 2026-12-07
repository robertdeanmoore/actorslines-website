import { Badge } from "../ui/Badge";
import Table from "../ui/Table";
import competitorData from "../../data/competitors.json";
import type { PublicPricingOffer } from "../../lib/pricing";
import {
  computeFeatureCoveragePct,
  computeSixMonthGbp,
  formatReviewDate,
  type CompetitorRival,
} from "../../lib/competitorReview";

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

export interface CompetitorComparisonTableProps {
  offers?: PublicPricingOffer[];
}

const competitors = competitorData as CompetitorDataset;

export default function CompetitorComparisonTable({ offers }: CompetitorComparisonTableProps = {}) {
  const reviewedDate = formatReviewDate(competitors.last_reviewed_date);
  const fxRateDate = formatReviewDate(competitors.fx_rate_date);

  const singleOffer = offers?.find((o) => o.product_code === "single_play_6mo");
  const unlimitedOffer = offers?.find((o) => o.product_code === "unlimited_6mo");
  const singleGbp = singleOffer
    ? singleOffer.effective_price_pence / 100
    : competitors.actors_lines.single_6mo_gbp;
  const unlimitedGbp = unlimitedOffer
    ? unlimitedOffer.effective_price_pence / 100
    : competitors.actors_lines.unlimited_6mo_gbp;

  return (
    <section
      id="comparison"
      className="al-pricing-comparison al-anchor-target"
      aria-labelledby="al-pricing-comparison-heading"
    >
      <div className="al-pricing-comparison__header">
        <div>
          <Badge tone="neutral">OUR OWN VIEW</Badge>
          <p className="al-pricing-comparison__reviewed">
            Last reviewed on {reviewedDate} (auto-checked rows; held rows show individual status)
          </p>
        </div>
        <h2 id="al-pricing-comparison-heading">How Actors Lines compares over 6 months</h2>
      </div>

      <Table caption="Six-month cost and feature comparison" label="Competitor pricing comparison">
        <thead>
          <tr>
            <th scope="col">App</th>
            <th scope="col">Pricing model</th>
            <th scope="col" className="al-num">6-month window cost</th>
            <th scope="col" className="al-num">Feature coverage †</th>
            <th scope="col">Notes / Platform</th>
          </tr>
        </thead>
        <tbody>
          <tr className="al-pricing-table-row--highlight">
            <th scope="row">{competitors.actors_lines.name}</th>
            <td>{competitors.actors_lines.pricing_model}</td>
            <td className="al-num">
              £{singleGbp.toFixed(2)} Single / £{unlimitedGbp.toFixed(2)} Unlimited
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
            const canShowFxGbp =
              rival.currency === "USD" &&
              rival.auto_check &&
              rival.source_type !== "blog" &&
              rival.six_month_native_amount !== null &&
              gbpAmount !== null;
            const sixMonthCost = canShowFxGbp
              ? `$${rival.six_month_native_amount!.toFixed(2)} USD (~£${gbpAmount!.toFixed(2)}*)`
              : rival.six_month_cost_display;
            const verificationText = rival.auto_check
              ? `Verified ${formatReviewDate(rival.last_verified ?? competitors.last_reviewed_date)}`
              : rival.last_verified
                ? `Snapshot ${formatReviewDate(rival.last_verified)}`
                : "Not verified on primary store";
            return (
              <tr key={rival.id}>
                <th scope="row">{rival.name}</th>
                <td>{rival.pricing_model}</td>
                <td className="al-num">{sixMonthCost}</td>
                <td className="al-num">{coverage}%†</td>
                <td>
                  <div>
                    {rival.notes ? `${rival.notes} ` : ""}
                    <span className="al-pricing-comparison__platform">{rival.platform}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    {!rival.auto_check ? <Badge tone="warn">Unverified</Badge> : null}
                    <span>{verificationText}</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      <aside className="al-pricing-footnotes" aria-label="Comparison notes">
        <p>
          † Feature coverage compares our count of core line-learning features against each app's
          publicly listed features (our features ÷ their features × 100%), based on our own review.
          Scores over 100% mean Actors Lines includes more listed features than that app.
        </p>
        <p>
          * Converted from USD to GBP using the Frankfurter / ECB exchange rate on {fxRateDate} (1
          USD = {competitors.fx_usd_to_gbp} GBP). Original vendor prices are billed in USD and may
          vary with exchange rates or store fees.
        </p>
      </aside>
    </section>
  );
}
