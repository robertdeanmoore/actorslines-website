import type { Licence, ProductCode } from "./types";

type LicenceLike = Pick<Licence, "user_id" | "product_code" | "starts_at" | "ends_at" | "status">;

/** Tier rank per product (mirrors the app's Entitlements.kt ranks). Higher beats lower. */
export const PRODUCT_RANK: Record<ProductCode, number> = {
  free: 0,
  group_member: 10,
  single_play_6mo: 20,
  trial_30d: 30,
  unlimited_6mo: 40,
  group_master: 50,
  comp_rolling: 60,
  admin_full: 70,
};

/**
 * The licence in force at `now` for each user (WIP #269 F12): active and started and not yet ended.
 * When several qualify, the highest PRODUCT_RANK wins, then the latest ends_at (P2.2a: a stacked
 * unlimited renewal must beat an older single-play licence even when the single play ends later).
 * Users with none are absent from the map.
 */
export function currentLicenceByUser(
  rows: LicenceLike[],
  now: Date = new Date(),
): Map<string, LicenceLike> {
  const t = now.getTime();
  const best = new Map<string, LicenceLike>();
  for (const l of rows) {
    if (l.status !== "active") continue;
    if (Date.parse(l.starts_at) > t || Date.parse(l.ends_at) <= t) continue;
    const prev = best.get(l.user_id);
    if (
      !prev ||
      PRODUCT_RANK[l.product_code] > PRODUCT_RANK[prev.product_code] ||
      (PRODUCT_RANK[l.product_code] === PRODUCT_RANK[prev.product_code] &&
        Date.parse(l.ends_at) > Date.parse(prev.ends_at))
    ) {
      best.set(l.user_id, l);
    }
  }
  return best;
}
