// Per-user redeem attempt limit and safe 500 text. No Deno or network imports, so node --test can load it.

export const REDEEM_LIMITS = [
  { bucket: "redeem-h", max: 10, window: "1 hour" },
  { bucket: "redeem-d", max: 30, window: "1 day" },
] as const;

export const RATE_LIMIT_MESSAGE = "Too many attempts. Please wait a while, then try again.";
export const SERVER_ERROR_MESSAGE = "Something went wrong. Please try again shortly.";

type Hit = (
  args: { p_bucket: string; p_max: number; p_window: string },
) => PromiseLike<{ data: unknown; error: unknown }>;

/**
 * False only when public.rate_limit_hit says the caller is over a limit. A broken limiter allows the
 * redeem: a paying customer must not be blocked, and codes are too long to guess.
 */
export async function redeemAllowed(hit: Hit, userId: string): Promise<boolean> {
  for (const { bucket, max, window } of REDEEM_LIMITS) {
    const { data, error } = await hit({ p_bucket: `${bucket}:${userId}`, p_max: max, p_window: window });
    if (error) console.error(`[redeem-code] rate_limit_hit failed bucket=${bucket}`, error);
    else if (data === false) return false;
  }
  return true;
}
