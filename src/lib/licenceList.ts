import type { Licence } from "./types";

type LicenceLike = Pick<Licence, "user_id" | "product_code" | "starts_at" | "ends_at" | "status">;

/**
 * The licence in force at `now` for each user (WIP #269 F12): active and started and not yet ended.
 * When several qualify, the one that ends last wins. Users with none are absent from the map.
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
    if (!prev || Date.parse(l.ends_at) > Date.parse(prev.ends_at)) best.set(l.user_id, l);
  }
  return best;
}
