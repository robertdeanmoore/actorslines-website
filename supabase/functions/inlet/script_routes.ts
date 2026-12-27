// Script-report routes (WIP #255 P8.2, C4 (f)). They never accept INLET_TOKEN: that token is readable on the
// NAS by AI agents. The collecting container signs each call with its own Ed25519 key; this function holds only
// the public half (secret SCRIPT_INLET_PUBLIC_KEY, base64 of the 32 raw bytes). No key set = closed (503).
// The routes themselves are built in P8.5; a correctly signed call gets 501 until then.
//
// Signed text: "<METHOD>\n<route>\n<unix seconds>\n<sha256 hex of body>".
// Headers: Authorization: Signature <base64>, X-Script-Timestamp: <unix seconds>.

export const SCRIPT_ROUTES = ["script-pending", "script-confirm", "script-status"];
export const MAX_SKEW_SECONDS = 300;

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fromBase64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function signedText(method: string, route: string, timestamp: string, body: string): Promise<Uint8Array<ArrayBuffer>> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  const hex = Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
  // Copied so the type is ArrayBuffer-backed under Node's typings too.
  return new Uint8Array(new TextEncoder().encode(`${method}\n${route}\n${timestamp}\n${hex}`));
}

export async function handleScriptRoute(req: Request, route: string, publicKey: string | undefined, now: Date): Promise<Response> {
  let key: CryptoKey;
  try {
    const raw = fromBase64((publicKey ?? "").trim());
    if (raw.length !== 32) throw new Error("length");
    key = await crypto.subtle.importKey("raw", raw, { name: "Ed25519" }, false, ["verify"]);
  } catch {
    console.error("[inlet] SCRIPT_INLET_PUBLIC_KEY unset or not a key: failing closed");
    return json({ error: "unavailable" }, 503);
  }
  const header = req.headers.get("Authorization") ?? "";
  const timestamp = req.headers.get("X-Script-Timestamp") ?? "";
  let valid = false;
  if (header.startsWith("Signature ") && /^[0-9]{1,12}$/.test(timestamp) &&
    Math.abs(now.getTime() / 1000 - Number(timestamp)) <= MAX_SKEW_SECONDS) {
    try {
      const body = await req.text();
      valid = body.length <= 8192 && await crypto.subtle.verify(
        { name: "Ed25519" }, key, fromBase64(header.slice(10)), await signedText(req.method, route, timestamp, body));
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    console.warn("[inlet] script route refused");
    return new Response(null, { status: 401 });
  }
  return json({ error: "not built yet" }, 501);
}
