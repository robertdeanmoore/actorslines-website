import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import type { Licence, ProductCode, RedemptionCode } from "../../lib/types";
import { PRODUCT_LABELS } from "../../lib/types";
import { formatDate } from "../../lib/entitlements";
import { isNightTheme } from "../../lib/theme";
import { redeemKey, redeemKeyFromOrderRef } from "../../lib/redeemOrderRef";
import { Container } from "../../components/ui/Layout";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import LinkButton from "../../components/ui/LinkButton";
import Callout from "../../components/ui/Callout";
import { Badge } from "../../components/ui/Badge";
import { Field, Input, Select } from "../../components/ui/Field";

interface UserResult {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
}

interface Redeemer {
  licenceId: number;
  userId: string | null;
  email: string | null;
  startsAt: string;
  status: string;
}

type CodeRow = RedemptionCode & { hash8: string };

const MINTABLE_PRODUCTS: ProductCode[] = ["single_play_6mo", "unlimited_6mo", "comp_rolling", "admin_full"];

export default function AdminLicencesPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserResult[]>([]);
  const [searching, setSearching] = useState(false);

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

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    const { data } = await supabase.rpc("admin_search_users", { p_query: query.trim() });
    setResults((data as UserResult[]) ?? []);
    setSearching(false);
  }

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

  const card = "bg-white rounded-xl shadow-sm p-6";

  if (isNightTheme()) {
    // Night look: same query/results/mint state, search/mintCode handlers and RPC calls as below.
    return (
      <Container size="page" className="al-members">
        <div className="al-page-head">
          <h1 className="al-page-title">Box office — licences</h1>
          <LinkButton to="/admin" variant="secondary">← Request queue</LinkButton>
        </div>

        <Card as="div" className="mt-6">
          <h2 className="al-card__title">Find a user</h2>
          <p className="mt-1 text-sm al-panel-text">
            Search by email or display name, then open their licence page to grant or revoke.
          </p>
          <form onSubmit={search} className="mt-4 flex items-end gap-2">
            <Field label="Email or display name" className="flex-1">
              {(control) => (
                <Input {...control} placeholder="name@example.com"
                  value={query} onChange={(e) => setQuery(e.target.value)} />
              )}
            </Field>
            <Button type="submit" busy={searching}>
              {searching ? "Searching…" : "Search"}
            </Button>
          </form>
          {results.length > 0 && (
            <ul className="al-card-list mt-4">
              {results.map((u) => (
                <li key={u.id}>
                  <Link
                    to={`/admin/licences/${u.id}`}
                    className="flex items-center gap-3 px-3 py-2 text-sm"
                  >
                    <span className="flex-1 font-medium">{u.display_name || "(no name)"}</span>
                    <span>{u.email}</span>
                    {u.role === "admin" && <Badge tone="lilac">admin</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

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
                    <span>{c.redeemed_count}/{c.max_uses} used</span>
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

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-2xl font-bold text-brand">Box office — licences</h1>
        <Link to="/admin" className="text-sm text-brand hover:underline">← Request queue</Link>
      </div>

      <div className={card}>
        <h2 className="font-semibold text-gray-900">Find a user</h2>
        <p className="mt-1 text-xs text-gray-500">
          Search by email or display name, then open their licence page to grant or revoke.
        </p>
        <form onSubmit={search} className="mt-4 flex gap-2">
          <input
            placeholder="name@example.com"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <button
            disabled={searching}
            className="rounded-md bg-brand text-white px-4 py-2 text-sm font-semibold hover:bg-brand-light disabled:opacity-50"
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {results.length > 0 && (
          <div className="mt-4 space-y-1">
            {results.map((u) => (
              <Link
                key={u.id}
                to={`/admin/licences/${u.id}`}
                className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-gray-100"
              >
                <span className="flex-1 font-medium text-gray-900">{u.display_name || "(no name)"}</span>
                <span className="text-gray-500">{u.email}</span>
                {u.role === "admin" && (
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">admin</span>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className={card}>
        <h2 className="font-semibold text-gray-900">Redemption codes</h2>
        <p className="mt-1 text-xs text-gray-500">
          Under Codes-first, this is the actual sales mechanism — payment arrives by any means,
          mint a code, hand it to the buyer. The plaintext is shown exactly once.
        </p>
        <form onSubmit={mintCode} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="text-xs text-gray-600">
            Product
            <select
              value={mintProduct}
              onChange={(e) => setMintProduct(e.target.value as ProductCode)}
              className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            >
              {MINTABLE_PRODUCTS.map((p) => (
                <option key={p} value={p}>{PRODUCT_LABELS[p]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-gray-600">
            Expires (optional)
            <input
              type="date"
              value={mintExpires}
              onChange={(e) => setMintExpires(e.target.value)}
              className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
          </label>
          <label className="text-xs text-gray-600">
            Max uses
            <input
              type="number"
              min={1}
              value={mintMaxUses}
              onChange={(e) => setMintMaxUses(Number(e.target.value))}
              className="mt-1 block w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            />
          </label>
          <button
            disabled={minting}
            className="rounded-md bg-brand text-white px-4 py-2 text-sm font-semibold hover:bg-brand-light disabled:opacity-50"
          >
            {minting ? "Minting…" : "Mint code"}
          </button>
        </form>
        {mintError && (
          <div role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            Could not mint code: {mintError}
          </div>
        )}
        {mintedPlaintext && (
          <div className="mt-3 flex items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm">
            <code className="flex-1 font-mono tracking-widest">{mintedPlaintext}</code>
            <button
              onClick={() => navigator.clipboard.writeText(mintedPlaintext)}
              className="text-xs font-semibold text-brand hover:underline"
            >
              Copy
            </button>
            <span className="text-xs text-amber-700">shown once — copy it now</span>
          </div>
        )}

        <div className="mt-4 space-y-1">
          {codes.map((c) => {
            const people = redeemers[redeemKey(c.code_hint, c.hash8)] ?? [];
            return (
              <div key={c.id} className="border-b border-gray-100 py-2 text-sm last:border-0">
                <div className="flex items-center gap-3">
                  <code className="text-gray-500">…{c.code_hint}</code>
                  <span className="flex-1 font-medium text-gray-900">{PRODUCT_LABELS[c.product_code]}</span>
                  <span className="text-gray-500">{c.redeemed_count}/{c.max_uses} used</span>
                  <span className="text-gray-500">{c.expires_at ? `expires ${formatDate(c.expires_at)}` : "no expiry"}</span>
                </div>
                {people.length > 0 && (
                  <ul className="mt-1 ml-6 space-y-1 text-xs text-gray-600" aria-label={`Redeemed by, code ending ${c.code_hint}`}>
                    {people.map((r) => (
                      <li key={r.licenceId} className="flex flex-wrap items-center gap-3">
                        <span>{redeemerText(r)}</span>
                        <span className="text-gray-500">{formatDate(r.startsAt)}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            r.status === "active" ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"
                          }`}
                        >
                          {r.status === "active" ? "active" : "revoked"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {codes.length === 0 && <p className="text-sm text-gray-500">No codes minted yet.</p>}
        </div>
      </div>
    </div>
  );
}
