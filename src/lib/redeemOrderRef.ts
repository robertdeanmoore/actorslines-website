// A redeemed licence's order_ref is written by redeem_code_tx as
// 'redeem:' || code_hint || ':' || left(code_hash, 8) (migrations 0018, 0023).
// Pure helpers so the admin pages can link a licence back to its code without ever
// holding or showing a full hash.

export interface RedeemRef {
  hint: string;
  hashPrefix: string;
}

export function parseRedeemOrderRef(orderRef: string | null | undefined): RedeemRef | null {
  if (!orderRef || !orderRef.startsWith("redeem:")) return null;
  const rest = orderRef.slice("redeem:".length);
  const sep = rest.lastIndexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  return { hint: rest.slice(0, sep), hashPrefix: rest.slice(sep + 1) };
}

/** Key joining a licence's order_ref to a code row: hint plus first 8 chars of its hash. */
export function redeemKey(hint: string, hashPrefix: string): string {
  return `${hint}:${hashPrefix.slice(0, 8)}`;
}

export function redeemKeyFromOrderRef(orderRef: string | null | undefined): string | null {
  const ref = parseRedeemOrderRef(orderRef);
  return ref ? redeemKey(ref.hint, ref.hashPrefix) : null;
}
