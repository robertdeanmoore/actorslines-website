// WIP #255 P8.2: script reports never leave through the support and enhancement routes, and the script
// routes refuse the normal inlet token. Synthetic rows only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleInlet, type InletDeps } from "./core.ts";
import { signedText } from "./script_routes.ts";

const TOKEN = "t".repeat(64);
const BASE = "https://proj.supabase.co/functions/v1/inlet";
const NOW = new Date("2027-01-10T12:00:00Z");

const request = (id: number, kind: string) => ({
  id, kind, title: `title ${id}`, goal: "g", where_in_app: "w", how_it_works: "h", usage_frequency: "", extra_notes: "",
  status: "ready_for_dev", source: "app", ready_at: "2027-01-01T00:00:00Z", created_at: "2027-01-01T00:00:00Z",
  inlet_acked_at: null,
});

// A fake PostgREST that honours `kind=neq.script`, so a missing filter shows up as a leaked row.
function deps(extra: Partial<InletDeps> = {}) {
  const urls: string[] = [];
  const requests = [
    ...Array.from({ length: 25 }, (_, i) => request(i + 1, "script")),
    request(99, "support"),
  ];
  const fetchFn = (async (input: string) => {
    const url = decodeURIComponent(String(input));
    urls.push(url);
    const filtered = url.includes("kind=neq.script") ? requests.filter((r) => r.kind !== "script") : requests;
    let out: unknown = [];
    if (url.includes("/enhancement_requests?")) {
      const limit = Number(/[?&]limit=(\d+)/.exec(url)?.[1] ?? 1000);
      out = filtered.slice(0, limit);
    } else if (url.includes("/request_attachments?")) {
      out = url.includes("enhancement_requests.kind=neq.script") ? [] : [{ id: 1, request_id: 1, storage_path: "x" }];
    } else if (url.includes("/inlet_dispatches?") && url.includes("status=eq.pending")) {
      out = url.includes("enhancement_requests!inner(kind)") && url.includes("enhancement_requests.kind=neq.script")
        ? [] : [{ submission_id: "s", request_id: 1, kind: "defect", admin_prompt: "p", status: "pending", created_at: "x" }];
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  const d: InletDeps = {
    token: TOKEN, supabaseUrl: "https://proj.supabase.co", serviceKey: "svc", fetchFn, now: () => NOW, ...extra,
  };
  return { d, urls };
}

const get = (path: string, headers: Record<string, string>) => new Request(BASE + path, { headers });
const bearer = { Authorization: `Bearer ${TOKEN}` };

test("both list paths filter in the query: 25 waiting script rows neither leak nor hide normal work", async () => {
  const { d, urls } = deps();
  const body = await (await handleInlet(get("", bearer), d)).json();
  assert.deepEqual(body.items.map((i: { request_id: number }) => i.request_id), [99]);
  for (const u of urls.filter((x) => x.includes("/enhancement_requests?"))) assert.ok(u.includes("kind=neq.script"), u);
});

test("a script row is dropped even if a query returned it", async () => {
  const rows = [request(1, "script")];
  const fetchFn = (async (u: string) => new Response(JSON.stringify(
    String(u).includes("/enhancement_requests?") ? rows
      : String(u).includes("status=eq.pending")
        ? [{ submission_id: "s", request_id: 1, kind: "defect", admin_prompt: "p", status: "pending", created_at: "x" }] : [],
  ))) as unknown as typeof fetch;
  const body = await (await handleInlet(get("", bearer), { ...deps().d, fetchFn })).json();
  assert.deepEqual(body.items, []);
});

test("audio-pending filters on the request's kind", async () => {
  const { d, urls } = deps();
  const body = await (await handleInlet(get("/audio-pending", bearer), d)).json();
  assert.deepEqual(body.items, []);
  assert.ok(urls[0].includes("enhancement_requests.kind=neq.script"));
});

test("script routes: closed without a key, never open to the inlet token, open only to a fresh signature", async () => {
  const closed = deps();
  for (const route of ["/script-pending", "/script-status", "/script-confirm"]) {
    assert.equal((await handleInlet(get(route, bearer), closed.d)).status, 503, route);
  }
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const scriptPublicKey = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))));
  const { d, urls } = deps({ scriptPublicKey });
  assert.equal((await handleInlet(get("/script-pending", bearer), d)).status, 401);
  const call = async (seconds: number, route = "script-pending") => {
    const ts = String(seconds);
    const sig = await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, await signedText("GET", "script-pending", ts, ""));
    return handleInlet(get(`/${route}`, {
      Authorization: `Signature ${btoa(String.fromCharCode(...new Uint8Array(sig)))}`, "X-Script-Timestamp": ts,
    }), d);
  };
  const now = NOW.getTime() / 1000;
  assert.equal((await call(now)).status, 501);
  assert.equal((await call(now - 301)).status, 401);
  assert.equal((await call(now, "script-status")).status, 401, "signature is bound to the route");
  assert.equal(urls.length, 0, "no database read on any refused or unbuilt script call");
});

// Each filter on its own: the fake returns rows whatever is asked, so every later query still runs.
async function urlsFor(path: string) {
  const urls: string[] = [];
  const fetchFn = (async (input: string) => {
    const url = decodeURIComponent(String(input));
    urls.push(url);
    const out = url.includes("/enhancement_requests?") ? [request(99, "support")]
      : url.includes("/request_attachments?") ? [{ id: 1, request_id: 99, storage_path: "x", declared_mime: "audio/mp4" }]
      : url.includes("status=eq.pending")
        ? [{ submission_id: "s", request_id: 99, kind: "defect", admin_prompt: "p", status: "pending", created_at: "x" }]
        : [];
    return new Response(JSON.stringify(out));
  }) as unknown as typeof fetch;
  await handleInlet(get(path, bearer), { ...deps().d, fetchFn });
  return urls;
}
const OWN = "&kind=neq.script";
const EMBED = ["enhancement_requests!inner(kind)", "&enhancement_requests.kind=neq.script"];

test("dispatch list: the list query, the request query and the legacy query each carry their filter", async () => {
  const urls = await urlsFor("");
  const list = urls.find((u) => u.includes("/inlet_dispatches?") && u.includes("status=eq.pending"))!;
  for (const part of EMBED) assert.ok(list.includes(part), `dispatch list: ${part}`);
  const byId = urls.filter((u) => u.includes("/enhancement_requests?id=in."));
  assert.ok(byId.length > 0, "dispatch request query ran");
  for (const u of byId) assert.ok(u.includes(OWN), "dispatch request query");
  const legacy = urls.find((u) => u.includes("status=eq.ready_for_dev"))!;
  assert.ok(legacy.includes(OWN), "legacy query");
});

test("audio route: the attachment query and the request query each carry their filter", async () => {
  const urls = await urlsFor("/audio-pending");
  const list = urls.find((u) => u.includes("/request_attachments?"))!;
  for (const part of EMBED) assert.ok(list.includes(part), `audio attachments: ${part}`);
  const byId = urls.find((u) => u.includes("/enhancement_requests?id=in."))!;
  assert.ok(byId && byId.includes(OWN), "audio request query");
});

