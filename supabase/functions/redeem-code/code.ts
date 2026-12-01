// Pure code canonicalisation for redeem-code. No Deno or network imports, so node --test can load it.

/** Crockford base32 alphabet used by admin_create_redemption_code (no I, L, O, U). */
export const MINT_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const BODY = new RegExp(`^AL[${MINT_ALPHABET}]{8}$`);

/**
 * Turn user input into the exact string the mint hashed: `AL-XXXX-XXXX`.
 * Trims, uppercases, drops whitespace and hyphens, validates `AL` + 8 mint-alphabet chars,
 * then re-inserts the hyphens. Returns null when the input cannot be a minted code.
 */
export function canonicalCode(input: string): string | null {
  const stripped = input.trim().toUpperCase().replace(/[-\s]/g, "");
  if (!BODY.test(stripped)) return null;
  return `AL-${stripped.slice(2, 6)}-${stripped.slice(6, 10)}`;
}
