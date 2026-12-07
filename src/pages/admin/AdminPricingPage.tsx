import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useAuth } from "../../auth/AuthContext";
import MfaStepUp from "../../components/MfaStepUp";
import Button from "../../components/ui/Button";
import Callout from "../../components/ui/Callout";
import { Badge } from "../../components/ui/Badge";
import { Field, Input } from "../../components/ui/Field";
import { ConfirmDialog } from "../../components/ui/Modal";
import Table from "../../components/ui/Table";
import { formatPence } from "../../lib/entitlements";
import type { PricingTierCode, PricingTierSaleRow } from "../../lib/pricing";
import {
  buildSavePolicyParams,
  buildSaveTierSaleParams,
  computeDiscountPct,
  formatLondonDeadline,
  getSaleStatus,
  isAdminMutationAuditAction,
  londonInputToUtc,
  utcToLondonInput,
} from "../../lib/pricing";
import { resolveAdminAccess } from "../../lib/tutorials";

type PageMode = "loading" | "public" | "stepup" | "admin";

interface PolicyRow {
  price_lock_enabled: boolean;
  price_lock_upgrade_delta_enabled: boolean;
  returning_discount_pence: number;
  returning_window_days: number;
  eligible_sources: string[];
}

interface PreviewBreakdown {
  product_code: PricingTierCode;
  display_name: string;
  rrp_pence: number;
  resolved_price_pence: number;
  winning_rule: string;
  term_action: string;
  proposed_starts_at: string;
  proposed_ends_at: string;
}

interface AuditRow {
  id: number;
  actor: string | null;
  scope: string;
  action: string;
  before_state: unknown;
  after_state: unknown;
  note: string | null;
  created_at: string;
}

const gbp = (pence: number | null | undefined) =>
  pence == null ? "" : (pence / 100).toFixed(2);
const toPence = (gbpStr: string): number | null => {
  const v = Number.parseFloat(gbpStr);
  return Number.isFinite(v) ? Math.round(v * 100) : null;
};

function mapSaleRpcError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  if (message.includes("active_unlimited_sale_depends_on_single_floor")) {
    return "End or raise the Unlimited Plays sale first — its price relies on the Single Play sale floor.";
  }
  if (message.includes("unlimited_sale_below_effective_single_floor")) {
    return "Unlimited sale price cannot be lower than the effective Single Play price during its window.";
  }
  if (message.includes("sale_end_must_be_future_and_after_start")) {
    return "End time must be in the future and after the start time.";
  }
  if (message.includes("sale_price_must_be_below_rrp")) {
    return "Sale price must be less than the full price.";
  }
  return fallback;
}

export default function AdminPricingPage() {
  const { profile, loading: authLoading, needsMfa } = useAuth();
  const [mode, setMode] = useState<PageMode>("loading");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    let current = true;
    setMode("loading");
    void (async () => {
      const access = await resolveAdminAccess(profile, needsMfa);
      if (current) setMode(access);
    })();
    return () => {
      current = false;
    };
  }, [authLoading, needsMfa, profile, reloadKey]);

  if (mode === "loading") return <p aria-busy="true">Checking admin access…</p>;
  if (mode === "public")
    return (
      <p role="note">
        Pricing administration is restricted. Sign in as an admin and verify with your authenticator
        app.
      </p>
    );
  if (mode === "stepup")
    return (
      <section aria-label="Verify to edit pricing">
        <h2>Verify your authenticator code to edit pricing</h2>
        <MfaStepUp
          intro="You are signed in as an admin on a trusted device. Enter the 6-digit code from your authenticator app to edit pricing."
          onDone={() => setReloadKey((k) => k + 1)}
        />
      </section>
    );
  return <AdminPricingPanels />;
}

function AdminPricingPanels() {
  const [loadError, setLoadError] = useState<string | null>(null);

  // Section 1 state
  const [rrpSingle, setRrpSingle] = useState("");
  const [rrpUnlimited, setRrpUnlimited] = useState("");
  const [rrpNote, setRrpNote] = useState("");
  const [rrpMsg, setRrpMsg] = useState<string | null>(null);
  const [rrpErr, setRrpErr] = useState<string | null>(null);
  const [savingRrp, setSavingRrp] = useState(false);

  // Section 2 state: per-tier sale form (prices in pence, times as London datetime-local)
  const [sales, setSales] = useState<Record<PricingTierCode, PricingTierSaleRow | null>>({
    single_play_6mo: null,
    unlimited_6mo: null,
  });
  const [saleForm, setSaleForm] = useState<
    Record<PricingTierCode, { price: string; starts: string; ends: string }>
  >({
    single_play_6mo: { price: "", starts: "", ends: "" },
    unlimited_6mo: { price: "", starts: "", ends: "" },
  });
  const [saleMsg, setSaleMsg] = useState<string | null>(null);
  const [saleErr, setSaleErr] = useState<string | null>(null);
  const [savingSale, setSavingSale] = useState(false);
  const [endingSale, setEndingSale] = useState<PricingTierCode | null>(null);

  // Section 3 state
  const [policy, setPolicy] = useState<PolicyRow | null>(null);
  const [returningDiscount, setReturningDiscount] = useState("");
  const [returningWindow, setReturningWindow] = useState("");
  const [policyMsg, setPolicyMsg] = useState<string | null>(null);
  const [policyErr, setPolicyErr] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Section 4 state
  const [userQuery, setUserQuery] = useState("");
  const [userResults, setUserResults] = useState<Array<{ id: string; display_name: string }>>([]);
  const [previewUser, setPreviewUser] = useState<{ id: string; display_name: string } | null>(null);
  const [previewAt, setPreviewAt] = useState("");
  const [previews, setPreviews] = useState<PreviewBreakdown[] | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  // Section 5 state
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditDone, setAuditDone] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    const [rrps, tiers, pol] = await Promise.all([
      supabase.from("public_pricing_offers").select("product_code, rrp_pence, effective_price_pence"),
      supabase.from("pricing_tier_sales").select("*").order("updated_at", { ascending: false }),
      supabase.from("pricing_policy_config").select("*").limit(1),
    ]);
    if (rrps.error || tiers.error || pol.error) {
      setLoadError("Pricing configuration could not be loaded.");
      return;
    }
    const offers = (rrps.data ?? []) as Array<{
      product_code: PricingTierCode;
      rrp_pence: number;
      effective_price_pence: number;
    }>;
    for (const o of offers) {
      if (o.product_code === "single_play_6mo") setRrpSingle(gbp(o.rrp_pence));
      if (o.product_code === "unlimited_6mo") setRrpUnlimited(gbp(o.rrp_pence));
    }
    const byTier: Record<PricingTierCode, PricingTierSaleRow | null> = {
      single_play_6mo: null,
      unlimited_6mo: null,
    };
    for (const s of (tiers.data ?? []) as PricingTierSaleRow[]) {
      if (!byTier[s.product_code]) byTier[s.product_code] = s;
    }
    setSales(byTier);
    setSaleForm({
      single_play_6mo: {
        price: gbp(byTier.single_play_6mo?.sale_price_pence ?? null),
        starts: byTier.single_play_6mo ? utcToLondonInput(byTier.single_play_6mo.starts_at) : "",
        ends: byTier.single_play_6mo ? utcToLondonInput(byTier.single_play_6mo.ends_at) : "",
      },
      unlimited_6mo: {
        price: gbp(byTier.unlimited_6mo?.sale_price_pence ?? null),
        starts: byTier.unlimited_6mo ? utcToLondonInput(byTier.unlimited_6mo.starts_at) : "",
        ends: byTier.unlimited_6mo ? utcToLondonInput(byTier.unlimited_6mo.ends_at) : "",
      },
    });
    const p = ((pol.data ?? [])[0] ?? null) as PolicyRow | null;
    setPolicy(p);
    setReturningDiscount(p ? gbp(p.returning_discount_pence) : "");
    setReturningWindow(p ? String(p.returning_window_days) : "");
  }, []);

  const loadAudit = useCallback(async (offset: number) => {
    const { data, error } = await supabase
      .from("pricing_audit_log")
      .select("id, actor, scope, action, before_state, after_state, note, created_at")
      .order("created_at", { ascending: false })
      .range(offset, offset + 49);
    if (error) {
      setLoadError("The pricing audit log could not be loaded.");
      return;
    }
    const rows = (data ?? []) as AuditRow[];
    setAudit((prev) => (offset === 0 ? rows : [...prev, ...rows]));
    setAuditOffset(offset + rows.length);
    if (rows.length < 50) setAuditDone(true);
  }, []);

  useEffect(() => {
    void load();
    void loadAudit(0);
  }, [load, loadAudit]);

  const singleRrp = toPence(rrpSingle) ?? 0;
  const effectiveSingle = (() => {
    const s = sales.single_play_6mo;
    return s && getSaleStatus(s) === "active" ? s.sale_price_pence : singleRrp;
  })();

  async function saveBaseRrps() {
    setRrpErr(null);
    setRrpMsg(null);
    const s = toPence(rrpSingle);
    const u = toPence(rrpUnlimited);
    if (s == null || u == null || s <= 0 || u <= 0) return setRrpErr("Enter both prices in pounds, more than £0.");
    if (u < s) return setRrpErr("Unlimited must be at least Single Play's price.");
    setSavingRrp(true);
    const { error } = await supabase.rpc("admin_save_base_rrps", {
      p_single_rrp_pence: s,
      p_unlimited_rrp_pence: u,
      p_note: rrpNote.trim() || null,
    });
    setSavingRrp(false);
    if (error) {
      setRrpErr("Saving failed — try again.");
      return;
    }
    setRrpMsg(`Saved: Single Play ${formatPence(s)}, Unlimited Plays ${formatPence(u)}.`);
    setRrpNote("");
    await load();
    await loadAudit(0);
  }

  async function saveTierSale(tier: PricingTierCode) {
    setSaleErr(null);
    setSaleMsg(null);
    const form = saleForm[tier];
    const built = buildSaveTierSaleParams({
      tier,
      rrpSinglePence: toPence(rrpSingle),
      rrpUnlimitedPence: toPence(rrpUnlimited),
      pricePence: toPence(form.price),
      startsLondon: form.starts,
      endsLondon: form.ends,
      // For unlimited, the floor is Single Play's current effective price. Full window overlap
      // and the inverse guard (single sale must not undercut unlimited) are enforced in SQL.
      effectiveSinglePence: tier === "unlimited_6mo" ? effectiveSingle : 0,
      note: null,
    });
    if (!built.ok) return setSaleErr(built.error);
    setSavingSale(true);
    const { error } = await supabase.rpc("admin_save_tier_sale", built.payload);
    setSavingSale(false);
    if (error) {
      setSaleErr(mapSaleRpcError(error.message, "Saving the sale failed — try again."));
      return;
    }
    setSaleMsg(`Saved ${tier === "single_play_6mo" ? "Single Play" : "Unlimited Plays"} sale.`);
    await load();
    await loadAudit(0);
  }

  async function endTierSale(tier: PricingTierCode) {
    setSaleErr(null);
    setSaleMsg(null);
    setSavingSale(true);
    const { error } = await supabase.rpc("admin_end_tier_sale", { p_product_code: tier, p_note: null });
    setSavingSale(false);
    setEndingSale(null);
    if (error) {
      setSaleErr(mapSaleRpcError(error.message, "Ending the sale failed — try again."));
      return;
    }
    setSaleMsg("Sale ended.");
    await load();
    await loadAudit(0);
  }

  async function savePolicy() {
    setPolicyErr(null);
    setPolicyMsg(null);
    const built = buildSavePolicyParams({
      policy,
      returningDiscountPence: toPence(returningDiscount),
      returningWindowInput: returningWindow,
      note: null,
    });
    if (!built.ok) return setPolicyErr(built.error);
    setSavingPolicy(true);
    const { error } = await supabase.rpc("admin_save_pricing_policy", built.payload);
    setSavingPolicy(false);
    if (error) {
      setPolicyErr("Saving the rules failed — try again.");
      return;
    }
    setPolicyMsg("Saved lock & returning rules.");
    await load();
    await loadAudit(0);
  }

  async function searchUsers() {
    setSearching(true);
    const { data, error } = await supabase.rpc("admin_search_users", { p_query: userQuery.trim() });
    setSearching(false);
    if (error) {
      setPreviewErr("User search failed.");
      return;
    }
    setUserResults(
      ((data ?? []) as Array<{ id: string; display_name: string }>).slice(0, 10),
    );
  }

  async function runPreview() {
    setPreviewErr(null);
    if (!previewUser) return setPreviewErr("Pick a user to preview first.");
    const atIso = previewAt ? londonInputToUtc(previewAt) : null;
    if (previewAt && atIso == null) return setPreviewErr("Enter a valid preview date and time (UK).");
    const { data, error } = await supabase.rpc("admin_preview_user_pricing", {
      p_user: previewUser.id,
      p_at: atIso,
    });
    if (error) {
      setPreviewErr("The pricing preview failed — try again.");
      return;
    }
    setPreviews((data ?? []) as PreviewBreakdown[]);
  }

  const tierPanel = (tier: PricingTierCode, label: string) => {
    const sale = sales[tier];
    const status = getSaleStatus(sale);
    const form = saleForm[tier];
    const price = toPence(form.price);
    const rrp = tier === "single_play_6mo" ? singleRrp : toPence(rrpUnlimited) ?? 0;
    const pct = price != null && rrp > 0 ? computeDiscountPct(rrp, price) : 0;
    return (
      <fieldset className="al-paper p-4 rounded-lg" key={tier}>
        <legend className="font-semibold px-1">{label}</legend>
        <div className="flex items-center gap-2 mb-3">
          {sale ? (
            <Badge tone={status === "active" ? "ok" : status === "scheduled" ? "info" : "neutral"}>
              {status === "active" ? "Active" : status === "scheduled" ? "Scheduled" : "Expired"}
            </Badge>
          ) : (
            <Badge tone="neutral">No sale</Badge>
          )}
          {price != null && pct > 0 ? <Badge tone="ok">Saves {pct}% off £{(rrp / 100).toFixed(2)}</Badge> : null}
        </div>
        {sale && sale.cancelled_at == null ? (
          <p className="text-sm mb-3">
            Runs {formatLondonDeadline(sale.starts_at)} – {formatLondonDeadline(sale.ends_at)}
          </p>
        ) : null}
        <div className="grid gap-3">
          <Field label="Nominated sale price (£)" required>
            {(control) => (
              <Input
                {...control}
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={form.price}
                onChange={(e) =>
                  setSaleForm((f) => ({ ...f, [tier]: { ...f[tier], price: e.target.value } }))
                }
              />
            )}
          </Field>
          <Field label="Start date & time (UK — Europe/London)" required>
            {(control) => (
              <Input
                {...control}
                type="datetime-local"
                value={form.starts}
                onChange={(e) =>
                  setSaleForm((f) => ({ ...f, [tier]: { ...f[tier], starts: e.target.value } }))
                }
              />
            )}
          </Field>
          <Field label="End date & time (UK — Europe/London)" required>
            {(control) => (
              <Input
                {...control}
                type="datetime-local"
                value={form.ends}
                onChange={(e) =>
                  setSaleForm((f) => ({ ...f, [tier]: { ...f[tier], ends: e.target.value } }))
                }
              />
            )}
          </Field>
          <div className="flex gap-2">
            <Button type="button" busy={savingSale} onClick={() => void saveTierSale(tier)}>
              Save {label} sale
            </Button>
            {sale && getSaleStatus(sale) !== "expired" ? (
              <Button type="button" variant="ghost" onClick={() => setEndingSale(tier)}>
                End sale now
              </Button>
            ) : null}
          </div>
        </div>
      </fieldset>
    );
  };

  return (
    <div className="space-y-10">
      <h1>Pricing administration</h1>
      {loadError ? <p role="alert" className="text-red-600">{loadError}</p> : null}

      <section aria-labelledby="pricing-rrp-h">
        <h2 id="pricing-rrp-h">Base prices (RRP)</h2>
        <div className="al-paper p-4 rounded-lg grid gap-3 max-w-lg">
          <Field label="Single Play (6 months) — £" required>
            {(control) => (
              <Input {...control} type="number" step="0.01" min="0" inputMode="decimal"
                value={rrpSingle} onChange={(e) => setRrpSingle(e.target.value)} />
            )}
          </Field>
          <Field label="Unlimited Plays (6 months) — £" required help="Must be at least the Single Play price.">
            {(control) => (
              <Input {...control} type="number" step="0.01" min="0" inputMode="decimal"
                value={rrpUnlimited} onChange={(e) => setRrpUnlimited(e.target.value)} />
            )}
          </Field>
          <Field label="Note (stored in the audit log)" help="Optional — why the price changed.">
            {(control) => <Input {...control} value={rrpNote} onChange={(e) => setRrpNote(e.target.value)} />}
          </Field>
          {rrpErr ? <p role="alert">{rrpErr}</p> : null}
          {rrpMsg ? <Callout tone="success">{rrpMsg}</Callout> : null}
          <Button type="button" busy={savingRrp} onClick={() => void saveBaseRrps()}>
            Save base prices
          </Button>
        </div>
      </section>

      <section aria-labelledby="pricing-sales-h">
        <h2 id="pricing-sales-h">Sale scheduler</h2>
        <Callout tone="warning" title="UK pricing rule (DMCC Act 2024)" className="mb-4">
          Launch at the standard RRP (£9.99 / £14.99) first before running any sale (planned Jan
          2027). Under UK CMA / DMCC Act 2024 rules, struck-through “was” prices and “% off” badges
          may only be shown after the RRP has been genuinely charged for a reasonable period.
        </Callout>
        {saleErr ? <p role="alert">{saleErr}</p> : null}
        {saleMsg ? <Callout tone="success">{saleMsg}</Callout> : null}
        <div className="grid gap-6 md:grid-cols-2">
          {tierPanel("single_play_6mo", "Single Play Sale")}
          {tierPanel("unlimited_6mo", "Unlimited Plays Sale")}
        </div>
        {endingSale ? (
          <ConfirmDialog
            open={true}
            onClose={() => setEndingSale(null)}
            onConfirm={() => void endTierSale(endingSale)}
            title="End this sale now?"
            description="The sale stops immediately and prices return to the base RRP."
            confirmLabel="End sale"
            cancelLabel="Cancel"
            destructive={true}
            busy={savingSale}
          />
        ) : null}
      </section>

      <section aria-labelledby="pricing-policy-h">
        <h2 id="pricing-policy-h">Price-lock & returning-user rules</h2>
        <div className="flex flex-wrap gap-2 mb-3">
          <Badge tone="lilac">Paid licences only</Badge>
          <Badge tone="lilac">0-day grace</Badge>
          <Badge tone="lilac">Single → Unlimited £-delta rule</Badge>
        </div>
        <Callout tone="note" title="Best price wins">
          The resolver always charges the lowest of: any live sale price, the customer's price lock,
          the returning-customer price, or the upgrade delta — never more than the RRP.
        </Callout>
        <div className="al-paper p-4 rounded-lg grid gap-3 max-w-lg mt-3">
          <Field label="Returning discount (£ off)" required>
            {(control) => (
              <Input {...control} type="number" step="0.01" min="0" inputMode="decimal"
                value={returningDiscount} onChange={(e) => setReturningDiscount(e.target.value)} />
            )}
          </Field>
          <Field label="Returning window (days)" required help="How long after a licence ends a customer still counts as returning (1 to 3650 days).">
            {(control) => (
              <Input {...control} type="number" step="1" min="1" max="3650" inputMode="numeric"
                value={returningWindow} onChange={(e) => setReturningWindow(e.target.value)} />
            )}
          </Field>
          {policyErr ? <p role="alert">{policyErr}</p> : null}
          {policyMsg ? <Callout tone="success">{policyMsg}</Callout> : null}
          <Button type="button" busy={savingPolicy} onClick={() => void savePolicy()}>
            Save lock & returning rules
          </Button>
        </div>
      </section>

      <section aria-labelledby="pricing-preview-h">
        <h2 id="pricing-preview-h">Price resolver preview</h2>
        <div className="al-paper p-4 rounded-lg grid gap-3 max-w-lg">
          <Field label="Search users (name or email)">
            {(control) => (
              <Input {...control} value={userQuery} onChange={(e) => setUserQuery(e.target.value)} />
            )}
          </Field>
          <Button type="button" variant="secondary" busy={searching} onClick={() => void searchUsers()}>
            Search
          </Button>
          {userResults.length > 0 ? (
            <Field label="Preview for">
              {(control) => (
                <select
                  {...control}
                  value={previewUser?.id ?? ""}
                  onChange={(e) =>
                    setPreviewUser(userResults.find((u) => u.id === e.target.value) ?? null)
                  }
                  className="al-control"
                >
                  <option value="">Choose a user…</option>
                  {userResults.map((u) => (
                    <option key={u.id} value={u.id}>{u.display_name}</option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
          <Field label="Preview at timestamp (UK)" help="Optional — defaults to now.">
            {(control) => (
              <Input {...control} type="datetime-local" value={previewAt}
                onChange={(e) => setPreviewAt(e.target.value)} />
            )}
          </Field>
          {previewErr ? <p role="alert">{previewErr}</p> : null}
          <Button type="button" onClick={() => void runPreview()}>Run preview</Button>
        </div>
        {previews ? (
          <div className="grid gap-4 md:grid-cols-2 mt-4">
            {previews.map((p) => (
              <div key={p.product_code} className="al-paper p-4 rounded-lg">
                <h3>{p.display_name}</h3>
                <dl className="text-sm space-y-1">
                  <div><dt className="inline font-semibold">Resolved: </dt><dd className="inline">{formatPence(p.resolved_price_pence)}</dd></div>
                  <div><dt className="inline font-semibold">Rule: </dt><dd className="inline">{p.winning_rule}</dd></div>
                  <div><dt className="inline font-semibold">Term: </dt><dd className="inline">{p.term_action}</dd></div>
                  <div><dt className="inline font-semibold">Starts: </dt><dd className="inline">{formatLondonDeadline(p.proposed_starts_at)}</dd></div>
                  <div><dt className="inline font-semibold">Ends: </dt><dd className="inline">{formatLondonDeadline(p.proposed_ends_at)}</dd></div>
                </dl>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="pricing-audit-h">
        <h2 id="pricing-audit-h">Audit log</h2>
        <Table caption="Pricing configuration audit log" label="Pricing audit log">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Scope</th>
              <th scope="col">Action</th>
              <th scope="col">Actor</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {audit.map((a) => (
              <tr
                key={a.id}
                className={
                  isAdminMutationAuditAction(a.action) ? "al-pricing-table-row--highlight" : undefined
                }
              >
                <td>{formatLondonDeadline(a.created_at)}</td>
                <td>{a.scope}</td>
                <td>{a.action}</td>
                <td>{a.actor ?? "—"}</td>
                <td>{a.note ?? ""}</td>
              </tr>
            ))}
            {audit.length === 0 ? (
              <tr><td colSpan={5}>No pricing changes recorded yet.</td></tr>
            ) : null}
          </tbody>
        </Table>
        {!auditDone ? (
          <Button type="button" variant="secondary" className="mt-3" onClick={() => void loadAudit(auditOffset)}>
            Load older
          </Button>
        ) : null}
      </section>
    </div>
  );
}
