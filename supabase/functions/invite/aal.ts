// Reads the assurance level from the caller's own access token (no Deno APIs, so node --test can load it).
// This does NOT verify the token: call it only after auth.getUser() has accepted the same Authorization header.
// Identical copies live in each function that needs it (a function cannot import from another directory);
// supabase/functions/beta-decide/aal.test.ts asserts they match.

/** True only when the token says aal2 (authenticator code entered). Anything unreadable is false. */
export function isAal2(authHeader: string | null | undefined): boolean {
  const payload = /^Bearer\s+[^.\s]+\.([^.\s]+)\.[^.\s]+$/i.exec(authHeader ?? "")?.[1];
  if (!payload) return false;
  try {
    const b64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")));
    return claims?.aal === "aal2";
  } catch {
    return false;
  }
}
