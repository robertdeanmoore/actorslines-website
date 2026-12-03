import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { Licence, ProductCode, RedemptionCode } from "../../lib/types";
import { PRODUCT_LABELS } from "../../lib/types";
import { formatDate } from "../../lib/entitlements";
import { redeemKey, redeemKeyFromOrderRef } from "../../lib/redeemOrderRef";
import { codeUsesLabel } from "../../lib/codeUses";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import Callout from "../../components/ui/Callout";
import { Badge } from "../../components/ui/Badge";
import { Field, Input, Select } from "../../components/ui/Field";

interface Redeemer {
  licenceId: number;
  userId: string | null;
  email: string | null;
  startsAt: string;
  status: string;
}

type CodeRow = RedemptionCode & { hash8: string };

const MINTABLE_PRODUCTS: ProductCode[] = ["single_play_6mo", "unlimited_6mo", "comp_rolling", "admin_full"];

export default function AdminCodesPage() {
  const [codes, setCodes] = useState<CodeRow[]>([]);
  const [redeemers, setRedeemers] = useState<Record<string, Redeemer[]>>({});
  const [mintProduct, setMintProduct] = useState<ProductCode>("single_play_6mo");
  const [mintExpires, setMintExpires] = useState("");
  const [mintMaxUses, setMintMaxUses] = useState(1);
  const [minting, setMinting] = useState(false);
  const [mintedPlaintext, setMintedPlaintext] = useState("");
  const [mintError, setMintError] = useState("");

  async function loadCodes() {
    // code_hash is read only to take its first 8 chars (the join key in licences.order_ref);
    // the full hash is dropped here and never kept in state or rendered.
    const { data } = await supabase
      .from("redemption_codes")
      .select("id, code_hint, code_hash, product_code, expires_at, max_uses, redeemed_count, created_at")
      .order("created_at", { ascending: false });
    const rows = ((data as (RedemptionCode & { code_hash: string })[]) ?? []).map(
      ({ code_hash, ...rest }) => ({ ...rest, hash8: code_hash.slice(0, 8) }),
    );
    setCodes(rows);
    await loadRedeemers();
  }

  async function loadRedeemers() {
    const { data: licenceRows } = await supabase
      .from("licences")
      .select("id, user_id, status, starts_at, order_ref")
      .like("order_ref", "redeem:%")
      .order("starts_at", { ascending: false });
    const lic = (licenceRows as Pick<Licence, "id" | "user_id" | "status" | "starts_at" | "order_ref">[]) ?? [];
    const userIds = [...new Set(lic.map((l) => l.user_id).filter((id): id is string => id !== null))];
    const emails = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profiles } = await supabase.from("profiles").select("id, email").in("id", userIds);
      for (const pr of (profiles as { id: string; email: string | null }[]) ?? []) {
        if (pr.email) emails.set(pr.id, pr.email);
      }
    }
    const grouped: Record<string, Redeemer[]> = {};
    for (const l of lic) {
      const key = redeemKeyFromOrderRef(l.order_ref);
      if (!key) continue;
      (grouped[key] ??= []).push({
        licenceId: l.id,
        userId: l.user_id,
        email: l.user_id ? (emails.get(l.user_id) ?? null) : null,
        startsAt: l.starts_at,
        status: l.status,
      });
    }
    setRedeemers(grouped);
  }

  function redeemerText(r: Redeemer): string {
    if (r.userId === null) return "deleted account";
    return r.email ?? "(email unavailable)";
  }

  useEffect(() => {
    void loadCodes();
  }, []);

  async function mintCode(e: React.FormEvent) {
    e.preventDefault();
    setMinting(true);
    setMintedPlaintext("");
    setMintError("");
    const { data, error } = await supabase.rpc("admin_create_redemption_code", {
      p_product: mintProduct,
      p_expires: mintExpires ? new Date(mintExpires).toISOString() : null,
      p_max_uses: mintMaxUses,
    });
    setMinting(false);
    if (error) {
      console.error("admin_create_redemption_code failed", error);
      setMintedPlaintext("");
      setMintError(error.message);
      await loadCodes();
      return;
    }
    setMintedPlaintext(data as string);
    await loadCodes();
  }

  return (
    <Container size="page" className="al-members">
      <div className="al-page-head">
        <h1 className="al-page-title">Redemption codes</h1>
        <LinkButton to="/admin/licences" variant="secondary">← Box office</LinkButton>
      </div>

        <Card as="div" className="mt-6">
          <h2 className="al-card__title">Redemption codes</h2>
          <p className="mt-1 text-sm al-panel-text">
            Under Codes-first, this is the actual sales mechanism — payment arrives by any means,
            mint a code, hand it to the buyer. The plaintext is shown exactly once.
          </p>
          <form onSubmit={mintCode} className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Product">
              {(control) => (
                <Select {...control} value={mintProduct}
                  onChange={(e) => setMintProduct(e.target.value as ProductCode)}>
                  {MINTABLE_PRODUCTS.map((p) => (
                    <option key={p} value={p}>{PRODUCT_LABELS[p]}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Expires (optional)">
              {(control) => (
                <Input {...control} type="date" value={mintExpires}
                  onChange={(e) => setMintExpires(e.target.value)} />
              )}
            </Field>
            <Field label="Max uses">
              {(control) => (
                <Input {...control} type="number" min={1} className="w-20" value={mintMaxUses}
                  onChange={(e) => setMintMaxUses(Number(e.target.value))} />
              )}
            </Field>
            <Button type="submit" busy={minting}>
              {minting ? "Minting…" : "Mint code"}
            </Button>
          </form>
          {mintError && (
            <Callout tone="error" className="mt-3">
              Could not mint code: {mintError}
            </Callout>
          )}
          {mintedPlaintext && (
            <Callout tone="note" className="mt-3">
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono tracking-widest">{mintedPlaintext}</code>
                <Button variant="ghost" onClick={() => navigator.clipboard.writeText(mintedPlaintext)}>
                  Copy
                </Button>
                <span className="text-sm">shown once — copy it now</span>
              </div>
            </Callout>
          )}

          <ul className="al-card-list mt-4">
            {codes.map((c) => {
              const people = redeemers[redeemKey(c.code_hint, c.hash8)] ?? [];
              return (
                <li key={c.id} className="py-2 text-sm">
                  <div className="flex items-center gap-3">
                    <code>…{c.code_hint}</code>
                    <span className="flex-1 font-medium">{PRODUCT_LABELS[c.product_code]}</span>
                    <span>{codeUsesLabel(c.redeemed_count, c.max_uses)}</span>
                    <span>{c.expires_at ? `expires ${formatDate(c.expires_at)}` : "no expiry"}</span>
                  </div>
                  {people.length > 0 && (
                    <ul className="mt-1 ml-6 space-y-1 text-fg-muted" aria-label={`Redeemed by, code ending ${c.code_hint}`}>
                      {people.map((r) => (
                        <li key={r.licenceId} className="flex flex-wrap items-center gap-3">
                          <span>{redeemerText(r)}</span>
                          <span>{formatDate(r.startsAt)}</span>
                          <Badge tone={r.status === "active" ? "ok" : "neutral"}>{r.status === "active" ? "active" : "revoked"}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          {codes.length === 0 && <p className="text-sm">No codes minted yet.</p>}
        </Card>
    </Container>
  );
}
