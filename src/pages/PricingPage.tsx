import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth/AuthContext";
import { formatPence } from "../lib/entitlements";
import type {
  PriceChangeNotice,
  PricingQuote,
  PricingTierCode,
  PublicPricingOffer,
} from "../lib/pricing";
import {
  buildCardPersonalCopy,
  buildCustomerPricingBanner,
  computeDiscountPct,
  detectPriceChangeNotice,
  parsePriceChangedConflict,
} from "../lib/pricing";
import Callout from "../components/ui/Callout";
import PricingCard, { type PricingProduct } from "../components/ui/PricingCard";
import BasketPriceChangeBanner from "../components/pricing/BasketPriceChangeBanner";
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

const TIER_ORDER: PricingTierCode[] = ["single_play_6mo", "unlimited_6mo"];

export interface PricingPageProps {
  onStartCheckout?: (params: {
    productCode: PricingTierCode;
    expectedPricePence: number;
  }) => Promise<{ checkoutUrl?: string }>;
}

function offerToProduct(
  offer: PublicPricingOffer,
  tier: TierView,
  quote: PricingQuote | null,
  options: {
    ctaLabel: string;
    busy: boolean;
    onClick: () => void;
  },
): PricingProduct {
  const onSale = offer.sale_price_pence != null && offer.sale_price_pence < offer.rrp_pence;
  const personal = buildCardPersonalCopy(quote);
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
    eligibleBadge: personal.eligibleBadge,
    bestPriceNote: personal.bestPriceNote,
    period: "for 6 months",
    included: tier.included,
    cta: {
      label: options.ctaLabel,
      busy: options.busy,
      onClick: options.onClick,
    },
    smallPrint: personal.smallPrint,
  };
}

export default function PricingPage({ onStartCheckout }: PricingPageProps = {}) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [offers, setOffers] = useState<PublicPricingOffer[]>([]);
  const [quotes, setQuotes] = useState<Map<PricingTierCode, PricingQuote>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [priceChange, setPriceChange] = useState<PriceChangeNotice | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState<PricingTierCode | null>(null);
  const [checkoutNotice, setCheckoutNotice] = useState<{
    tone: "note" | "error";
    text: string;
  } | null>(null);

  const fetchPricingData = useCallback(async () => {
    const { data, error: offersErr } = await supabase
      .from("public_pricing_offers")
      .select("*");
    if (offersErr || !data) {
      return { ok: false as const, offers: [] as PublicPricingOffer[], quotes: new Map<PricingTierCode, PricingQuote>() };
    }
    const nextOffers = data as PublicPricingOffer[];
    const nextQuotes = new Map<PricingTierCode, PricingQuote>();
    if (session) {
      const { data: quoteRows, error: quoteErr } = await supabase.rpc("get_my_pricing_quote");
      if (!quoteErr && Array.isArray(quoteRows)) {
        for (const q of quoteRows as PricingQuote[]) nextQuotes.set(q.product_code, q);
      }
    }
    return { ok: true as const, offers: nextOffers, quotes: nextQuotes };
  }, [session]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    void (async () => {
      const res = await fetchPricingData();
      if (!current) return;
      if (!res.ok) {
        setError(true);
        setLoading(false);
        return;
      }
      setOffers(res.offers);
      setQuotes(res.quotes);
      setLoading(false);
    })();
    return () => {
      current = false;
    };
  }, [fetchPricingData]);

  const byTier = new Map(offers.map((o) => [o.product_code, o]));
  const personalBanner = buildCustomerPricingBanner(Array.from(quotes.values()));

  async function handlePriceChangedResponse(
    code: PricingTierCode,
    expectedPricePence: number,
    prevOffer: PublicPricingOffer | null,
    prevQuote: PricingQuote | null,
    conflict: Awaited<ReturnType<typeof parsePriceChangedConflict>>,
  ) {
    const refreshed = await fetchPricingData();
    if (refreshed.ok) {
      setOffers(refreshed.offers);
      setQuotes(refreshed.quotes);
    }
    const nextOffer = refreshed.ok
      ? refreshed.offers.find((o) => o.product_code === code) ?? null
      : null;
    const nextQuote =
      (refreshed.ok ? refreshed.quotes.get(code) : undefined) ?? conflict?.newQuote ?? null;
    const notice = detectPriceChangeNotice({
      productCode: code,
      previousPricePence: conflict?.previousPricePence ?? expectedPricePence,
      previousOffer: prevOffer,
      previousQuote: prevQuote,
      nextOffer,
      nextQuote,
      reason: conflict?.reason,
      deadlineIso: conflict?.deadlineIso,
    });
    if (notice) {
      setPriceChange(notice);
    }
  }

  async function handleCheckoutAction(code: PricingTierCode) {
    const prevOffer = byTier.get(code) ?? null;
    const prevQuote = quotes.get(code) ?? null;
    const expectedPricePence =
      prevQuote?.resolved_price_pence ?? prevOffer?.effective_price_pence ?? null;
    if (expectedPricePence == null) return;

    setCheckoutBusy(code);
    setCheckoutNotice(null);
    if (priceChange?.productCode === code) {
      setPriceChange(null);
    }

    const fresh = await fetchPricingData();
    if (!fresh.ok) {
      setCheckoutBusy(null);
      setCheckoutNotice({
        tone: "error",
        text: "Prices could not be verified right now — please try again shortly.",
      });
      return;
    }

    setOffers(fresh.offers);
    setQuotes(fresh.quotes);
    const nextOffer = fresh.offers.find((o) => o.product_code === code) ?? null;
    const nextQuote = fresh.quotes.get(code) ?? null;

    const localChange = detectPriceChangeNotice({
      productCode: code,
      previousPricePence: expectedPricePence,
      previousOffer: prevOffer,
      previousQuote: prevQuote,
      nextOffer,
      nextQuote,
    });
    if (localChange) {
      setPriceChange(localChange);
      setCheckoutBusy(null);
      return;
    }

    const activePricePence =
      nextQuote?.resolved_price_pence ?? nextOffer?.effective_price_pence ?? expectedPricePence;

    if (onStartCheckout) {
      try {
        const result = await onStartCheckout({
          productCode: code,
          expectedPricePence: activePricePence,
        });
        const directConflict = await parsePriceChangedConflict(result);
        if (directConflict) {
          await handlePriceChangedResponse(
            code,
            activePricePence,
            prevOffer,
            prevQuote,
            directConflict,
          );
          setCheckoutBusy(null);
          return;
        }
        if (result?.checkoutUrl) {
          window.location.assign(result.checkoutUrl);
        }
      } catch (err) {
        const conflict = await parsePriceChangedConflict(err);
        if (conflict) {
          await handlePriceChangedResponse(code, activePricePence, prevOffer, prevQuote, conflict);
          setCheckoutBusy(null);
          return;
        }
        setCheckoutNotice({
          tone: "error",
          text: "Checkout could not be started right now — please try again shortly.",
        });
      }
      setCheckoutBusy(null);
      return;
    }

    if (import.meta.env.VITE_CHECKOUT_ENABLED === "true" && session) {
      const { data, error: invokeErr } = await supabase.functions.invoke("create-checkout-session", {
        body: { product_code: code, expected_price_pence: activePricePence },
      });
      if (invokeErr) {
        const conflict = await parsePriceChangedConflict(invokeErr);
        if (conflict) {
          await handlePriceChangedResponse(code, activePricePence, prevOffer, prevQuote, conflict);
          setCheckoutBusy(null);
          return;
        }
        setCheckoutNotice({
          tone: "error",
          text: "Checkout could not be started right now — please try again shortly.",
        });
        setCheckoutBusy(null);
        return;
      }
      const url = (data as { checkout_url?: string } | null)?.checkout_url;
      if (url) {
        window.location.assign(url);
        setCheckoutBusy(null);
        return;
      }
    }

    setCheckoutBusy(null);
    if (!session) {
      navigate("/login");
      return;
    }
    setCheckoutNotice({
      tone: "note",
      text: `Online card checkout is not open yet during beta — your current verified price for ${TIERS[code].name} is ${formatPence(activePricePence)}.`,
    });
  }

  return (
    <div className="al-section">
      <h1>Pricing</h1>
      <p>
        Actors Lines is a one-off purchase for 6 months — never a subscription. Manual renewal:
        nothing is ever auto-billed, and your plays and data stay put if you don't renew.
      </p>

      {personalBanner ? (
        <Callout tone="tip" title={personalBanner.title} className="mb-6">
          <p>{personalBanner.body}</p>
          {personalBanner.upgradeNote ? <p className="mt-2">{personalBanner.upgradeNote}</p> : null}
        </Callout>
      ) : null}

      {priceChange ? (
        <BasketPriceChangeBanner
          reasonLabel={priceChange.reasonLabel}
          deadlineIso={priceChange.deadlineIso}
          oldPricePence={priceChange.oldPricePence}
          newPricePence={priceChange.newPricePence}
          className="mb-6"
        />
      ) : null}

      {checkoutNotice ? (
        <Callout tone={checkoutNotice.tone} className="mb-6">
          {checkoutNotice.text}
        </Callout>
      ) : null}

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
                    cta: { label: tier.ctaLabel, to: session ? "/profile" : "/login" },
                    manualRenewal: true,
                  }}
                  headingLevel={2}
                />
              );
            }
            const effectivePrice = quote?.resolved_price_pence ?? offer.effective_price_pence;
            const ctaLabel =
              priceChange?.productCode === code
                ? `Continue at ${formatPence(effectivePrice)}`
                : tier.ctaLabel;
            return (
              <PricingCard
                key={code}
                headingLevel={2}
                product={offerToProduct(offer, tier, quote, {
                  ctaLabel,
                  busy: checkoutBusy === code,
                  onClick: () => void handleCheckoutAction(code),
                })}
              />
            );
          })}
        </div>
      )}

      <p className="al-pricing-footnotes">
        Sale deadlines are shown in UK time (Europe/London).
      </p>

      <CompetitorComparisonTable offers={offers} />
    </div>
  );
}
