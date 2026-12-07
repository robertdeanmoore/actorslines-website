// Pure licence-expiry warning logic (P2.2a): when a user has stacked a higher-or-equal-rank
// renewal that runs well past the licence about to expire, the expiry warning is noise -- the
// newer licence supersedes it. Pure, so node --test can run it.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Tier rank per product (mirrors src/lib/licenceList.ts and the app's Entitlements.kt). */
const PRODUCT_RANK: Record<string, number> = {
  free: 0,
  group_member: 10,
  single_play_6mo: 20,
  trial_30d: 30,
  unlimited_6mo: 40,
  group_master: 50,
  comp_rolling: 60,
  admin_full: 70,
};

export interface WarnLicenceLike {
  id: number;
  user_id: string | null;
  product_code: string;
  ends_at: string;
}

/**
 * True when another active licence for the same user outranks (or matches) this one and ends more
 * than 7 days after it -- the "Your licence expires soon" email would only confuse.
 */
export function shouldSuppressExpiryWarning(
  licence: WarnLicenceLike,
  allUserActiveLicences: WarnLicenceLike[],
): boolean {
  const endsAt = Date.parse(licence.ends_at);
  return allUserActiveLicences.some((other) => {
    if (other.id === licence.id) return false;
    if (other.user_id !== licence.user_id) return false;
    if ((PRODUCT_RANK[other.product_code] ?? 0) < (PRODUCT_RANK[licence.product_code] ?? 0)) {
      return false;
    }
    return Date.parse(other.ends_at) > endsAt + 7 * DAY_MS;
  });
}
