import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthContext";
import { formatPence } from "../lib/entitlements";
import type { PricingQuote, PricingTierCode, PublicPricingOffer } from "../lib/pricing";
import { computeDiscountPct, formatLondonDeadline } from "../lib/pricing";
import PricingCard, { type PricingProduct } from "../components/ui/PricingCard";
import CompetitorComparisonTable from "../components/pricing/CompetitorComparisonTable";

interface TierView {
  name: string;
  included: string[];
  ctaLabel: string;
}

const TIERS: Record<PricingTierCode, TierView> = {
  single_play_6mo: {
    name: "Single Play",
    included: [
      "Scan or type one play",
      "Hide and reveal your lines",
      "Hear the other parts read aloud",
      "6 months' access to that play",
    ],
    ctaLabel: "Buy Single Play",
  },
  unlimited_6mo: {
    name: "Unlimited Plays",
    included: [
      "As many plays as you like",
      "Scan or type your scripts",
      "Selftape and cast export",
      "6 months of unlimited use",
    ],
    ctaLabel: "Buy Unlimited Plays",
  },
};

const WINNING_RULE_TEXT: Record<string, string> = {
  sale: "Sale price",
  price_lock: "Your price lock",
  upgrade_delta: "Upgrade price",
  returning: "Returning-customer price",
  rrp: "Full price",
};

const TIER_ORDER: PricingTierCode[] = ["single_play_6mo", "unlimited_6mo"];

function offerToProduct(
  offer: PublicPricingOffer,
  tier: TierView,
  quote: PricingQuote | null,
): PricingProduct {
  const onSale = offer.sale_price_pence != null && offer.sale_price_pence < offer.rrp_pence;
  const personalRule = quote?.winning_rule && quote.winning_rule !== "rrp";
  return {
    name: tier.name,
    bestValue: offer.product_code === "unlimited_6mo",
    price: formatPence(offer.effective_price_pence),
    rrpPence: offer.rrp_pence,
    salePricePence: onSale ? offer.sale_price_pence : null,
    discountPct: onSale
      ? offer.discount_pct || computeDiscountPct(offer.rrp_pence, offer.sale_price_pence ?? 0)
      : undefined,
    saleEndsAt: onSale ? offer.sale_ends_at : null,
    manualRenewal: true,
    eligibleBadge:
      personalRule && quote
        ? `${WINNING_RULE_TEXT[quote.winning_rule] ?? "Personal price"}: ${formatPence(quote.resolved_price_pence)}`
        : null,
    bestPriceNote:
      quote && quote.locked_price_pence != null && quote.locked_price_pence < offer.effective_price_pence
        ? `Best price for you: ${formatPence(quote.locked_price_pence)} (price lock)`
        : null,
    period: "for 6 months",
    included: tier.included,
    cta: { label: tier.ctaLabel },
  };
}

export default function PricingPage() {
  const { session } = useAuth();
  const [offers, setOffers] = useState<PublicPricingOffer[]>([]);
  const [quotes, setQuotes] = useState<Map<PricingTierCode, PricingQuote>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    void (async () => {
      const { data, error: offersErr } = await supabase
        .from("public_pricing_offers")
        .select("*");
      if (!current) return;
      if (offersErr || !data) {
        setError(true);
        setLoading(false);
        return;
      }
      setOffers(data as PublicPricingOffer[]);
      if (session) {
        const { data: quoteRows, error: quoteErr } = await supabase.rpc("get_my_pricing_quote");
        if (!current) return;
        if (!quoteErr && Array.isArray(quoteRows)) {
          const byTier = new Map<PricingTierCode, PricingQuote>();
          for (const q of quoteRows as PricingQuote[]) byTier.set(q.product_code, q);
          setQuotes(byTier);
        }
      } else {
        setQuotes(new Map());
      }
      if (current) setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [session]);

  const byTier = new Map(offers.map((o) => [o.product_code, o]));

  return (
    <div className="al-section">
      <h1>Pricing</h1>
      <p>
        Actors Lines is a one-off purchase for 6 months — never a subscription. Manual renewal:
        nothing is ever auto-billed, and your plays and data stay put if you don't renew.
      </p>

      {loading ? (
        <p aria-busy="true">Loading prices…</p>
      ) : error ? (
        <p role="alert">Prices could not be loaded right now — please try again shortly.</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {TIER_ORDER.map((code) => {
            const offer = byTier.get(code);
            const tier = TIERS[code];
            const quote = quotes.get(code) ?? null;
            if (!offer) {
              return (
                <PricingCard
                  key={code}
                  product={{
                    name: tier.name,
                    included: tier.included,
                    cta: { label: tier.ctaLabel },
                    manualRenewal: true,
                  }}
                  headingLevel={2}
                />
              );
            }
            return (
              <PricingCard
                key={code}
                headingLevel={2}
                product={{
                  ...offerToProduct(offer, tier, quote),
                  smallPrint: quote ? (
                    <>
                      {WINNING_RULE_TEXT[quote.winning_rule] ?? "Your price"}:{" "}
                      {formatPence(quote.resolved_price_pence)}
                      {quote.active_paid_ends_at
                        ? ` · current access runs to ${formatLondonDeadline(quote.active_paid_ends_at)}`
                        : null}
                      {quote.upgrade_delta_pence != null
                        ? ` · upgrade costs ${formatPence(quote.upgrade_delta_pence)} more`
                        : null}
                    </>
                  ) : (
                    "Manual renewal — never auto-renews."
                  ),
                }}
              />
            );
          })}
        </div>
      )}

      <p className="al-pricing-footnotes">
        Sale deadlines are shown in UK time (Europe/London).
      </p>

      <CompetitorComparisonTable />
    </div>
  );
}
