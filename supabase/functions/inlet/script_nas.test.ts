// WIP #255 P8.5: the three routes the NAS container calls. Synthetic rows only; a fake PostgREST and Storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleInlet, type InletDeps } from "./core.ts";
import { signedText } from "./script_routes.ts";

const BASE = "https://proj.supabase.co/functions/v1/inlet";
const NOW = new Date("2027-01-10T12:00:00Z");
const HANDOFF = "2027-01-09T10:00:00+00:00";

// RFC 8032 section 7.1, TEST 1. The container's signing test uses the same key and signed text, so the two
// halves cannot drift apart without one of them failing.
const SEED = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const PUBLIC = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
const fromHex = (h: string) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16));
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as Uint8Array).toString("base64");
const privateKey = await crypto.subtle.importKey(
  "pkcs8", fromHex("302e020100300506032b657004220420" + SEED), { name: "Ed25519" }, false, ["sign"]);

const files = (n: number, over: Record<string, unknown> = {}) => [
  ...Array.from({ length: n }, (_, i) => ["page", "preview"].map((role) => ({
    role, page_no: i + 3, declared_size: 10, storage_path: `script/7/${role}${i}.jpg`, status: "confirmed",
    sha256: "a".repeat(64), ...over,
  }))).flat(),
  { role: "bundle", page_no: null, declared_size: 5, storage_path: "script/7/b.json", status: "confirmed",
    sha256: "b".repeat(64), ...over },
];

const report = (over: Record<string, unknown> = {}) => ({
  request_id: 7, handoff_at: HANDOFF, contract_version: 1, edition: "Second", consent_version: "script-report-1",
  consent_at: "2027-01-08T00:00:00Z", received_at: "2027-01-08T00:00:00Z", delete_by: "2027-07-07T00:00:00Z",
  page_count: 1, state: "received", nas_received_at: null, closed_at: null, author_id: "secret-author",
  enhancement_requests: { title: "Zorb", goal: "Names go wrong.", app_version: "5.0.0", device_model: "P", android_sdk: 35 },
  script_report_pages: [{ page_no: 3, printed_page: "12", page_checks: { problems: ["words_wrong"] } }],
  script_report_files: files(1), ...over,
});

type Call = { method: string; url: string; body: unknown };
function world(opts: {
  reports?: Record<string, unknown>[]; deletions?: number[]; fail?: string; patched?: number; mailOk?: boolean; leftover?: number[];
} = {}) {
  const calls: Call[] = [];
  const fetchFn = (async (input: string, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input));
    const method = init.method ?? "GET";
    calls.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : null });
    if (opts.fail && url.includes(opts.fail)) return new Response("no", { status: 500 });
    let out: unknown = [];
    if (url.includes("/object/sign/")) {
      out = (calls.at(-1)!.body as { paths: string[] }).paths.map((p) => ({ path: p, signedURL: `/object/sign/script-reports/${p}?token=x` }));
    } else if (url.includes("/script_report_deletions?")) {
      out = (opts.deletions ?? []).map((request_id) => ({ request_id }));
    } else if (url.includes("/script_report_files?") && method === "GET") {
      out = (opts.leftover ?? []).map((request_id) => ({ request_id }));
    } else if (url.includes("/script_report_files?") && method === "DELETE") {
      out = [{ storage_path: "script/7/a.jpg" }];
    } else if (url.includes("/script_reports?")) {
      out = method === "PATCH" ? Array.from({ length: opts.patched ?? 1 }, () => ({})) : opts.reports ?? [report()];
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  const d: InletDeps = {
    token: "t".repeat(64), supabaseUrl: "https://proj.supabase.co", serviceKey: "svc", fetchFn, now: () => NOW,
    scriptPublicKey: b64(fromHex(PUBLIC)),
  };
  return { d, calls };
}

async function call(d: InletDeps, route: string, body?: unknown, opts: { query?: string; method?: string } = {}) {
  const method = opts.method ?? (body === undefined ? "GET" : "POST");
  const text = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  const ts = String(NOW.getTime() / 1000);
  const sig = await crypto.subtle.sign({ name: "Ed25519" }, privateKey, await signedText(method, route, ts, text));
  const res = await handleInlet(new Request(`${BASE}/${route}${opts.query ?? ""}`, {
    method, body: text || undefined,
    headers: { Authorization: `Signature ${b64(sig)}`, "X-Script-Timestamp": ts },
  }), d);
  return { status: res.status, body: res.status === 401 ? {} : await res.json() };
}

const writes = (calls: Call[]) => calls.filter((c) => c.method === "PATCH" || c.method === "DELETE");

test("signed text is the fixed string the container signs", async () => {
  const text = new TextDecoder().decode(await signedText("POST", "script-status", "1800000000", "{}"));
  assert.equal(text, "POST\nscript-status\n1800000000\n44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
});

test("pending returns handed-off reports with hashes and short links, and no identity", async () => {
  const { d, calls } = world();
  const { status, body } = await call(d, "script-pending");
  assert.equal(status, 200);
  const [item] = body.items;
  assert.equal(item.request_id, 7);
  assert.deepEqual(item.problems, ["words_wrong"]);
  assert.equal(item.files.length, 3);
  assert.ok(item.files.every((f: { sha256: string; url: string }) => f.sha256 && f.url.startsWith("https://proj.supabase.co/storage/v1/object/sign/script-reports/")));
  assert.doesNotMatch(JSON.stringify(body), /secret-author|author|email|storage_path/);
  assert.ok(calls[0].url.includes("handoff_at=not.is.null&nas_received_at=is.null&state=in.(received,looking)"));
  assert.doesNotMatch(calls[0].url, /author|profiles/);
  assert.equal(calls.find((c) => c.url.includes("/object/sign/"))!.body!.constructor, Object);
  assert.equal((calls.find((c) => c.url.includes("/object/sign/"))!.body as { expiresIn: number }).expiresIn, 300);
  assert.equal(writes(calls).length, 0);
});

test("reports that can never be served go back to the queue and do not block the ones behind them", async () => {
  const broken = (request_id: number) => report({ request_id, script_report_files: files(1, { status: "pending" }) });
  const { d, calls } = world({ reports: [broken(1), broken(2), broken(3), report({ request_id: 4 })] });
  const { body } = await call(d, "script-pending");
  assert.deepEqual(body.items.map((i: { request_id: number }) => i.request_id), [4]);
  const patches = writes(calls);
  assert.equal(patches.length, 3);
  assert.deepEqual(patches[0].body, { handoff_at: null, nas_refusal: "files" });
  assert.ok(patches[0].url.includes(`request_id=eq.1&nas_received_at=is.null&handoff_at=eq.${HANDOFF}`));
  assert.ok(calls[0].url.includes("limit=25"));
});

test("pending still serves three at most", async () => {
  const { d } = world({ reports: [1, 2, 3, 4, 5].map((request_id) => report({ request_id })) });
  assert.equal((await call(d, "script-pending")).body.items.length, 3);
});

test("query strings and wrong methods are refused before any database call", async () => {
  const { d, calls } = world();
  assert.equal((await call(d, "script-pending", undefined, { query: "?limit=100" })).status, 400);
  assert.equal((await call(d, "script-confirm", undefined)).status, 405);
  assert.equal((await call(d, "script-pending", { a: 1 })).status, 405);
  assert.equal(calls.length, 0);
});

test("hostile bodies are refused without a database call", async () => {
  const { d, calls } = world();
  for (const body of ["not json", "[]", "null", "{}", { request_id: "7", result: "received" }, { request_id: -1, result: "received" },
    { request_id: "7)&select=*", result: "received" }, { request_id: 7, result: "delete" },
    { request_id: 7, result: "refused", code: "because <b>", handoff_at: HANDOFF },
    { request_id: 7, result: "refused", code: "hash" }]) {
    assert.equal((await call(d, "script-confirm", body)).status, 400, JSON.stringify(body));
  }
  for (const ids of [[], ["1"], [1, "2)"], Array.from({ length: 201 }, (_, i) => i + 1), "1"]) {
    assert.equal((await call(d, "script-status", { request_ids: ids })).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("confirm received marks the report and deletes the website files; a repeat is harmless", async () => {
  const first = world();
  const body = { request_id: 7, result: "received" };
  assert.deepEqual((await call(first.d, "script-confirm", body)).body, { ok: true, status: "live" });
  const [patch, del, objects] = writes(first.calls);
  assert.deepEqual(patch.body, { nas_received_at: NOW.toISOString(), state: "looking", nas_refusal: null });
  assert.ok(del.url.includes("script_report_files?request_id=eq.7"));
  assert.deepEqual(objects.body, { prefixes: ["script/7/a.jpg"] });

  const again = world({ reports: [report({ state: "looking", nas_received_at: NOW.toISOString() })] });
  assert.equal((await call(again.d, "script-confirm", body)).status, 200);
  assert.ok(writes(again.calls).every((c) => c.method === "DELETE"), "no second state change");
});

test("confirm never deletes files of a report that was not handed over", async () => {
  const { d, calls } = world({ reports: [report({ handoff_at: null })], patched: 0 });
  assert.equal((await call(d, "script-confirm", { request_id: 7, result: "received" })).status, 409);
  assert.ok(!calls.some((c) => c.method === "DELETE"));
});

test("confirm tells the NAS to drop a withdrawn or deleted report", async () => {
  const gone = world({ reports: [report({ state: "withdrawn" })] });
  assert.equal((await call(gone.d, "script-confirm", { request_id: 7, result: "received" })).body.status, "withdrawn");
  assert.equal(writes(gone.calls).length, 0);
  const deleted = world({ reports: [], deletions: [7] });
  assert.equal((await call(deleted.d, "script-confirm", { request_id: 7, result: "received" })).body.status, "deleted");
  const never = world({ reports: [] });
  assert.equal((await call(never.d, "script-confirm", { request_id: 7, result: "received" })).status, 404);
});

test("confirm refused returns only the named hand-off to the queue and keeps the files", async () => {
  const { d, calls } = world();
  assert.equal((await call(d, "script-confirm", { request_id: 7, result: "refused", code: "hash", handoff_at: HANDOFF })).status, 200);
  const [patch] = writes(calls);
  assert.ok(patch.url.includes(`handoff_at=eq.${HANDOFF}`), patch.url);
  assert.deepEqual(patch.body, { handoff_at: null, nas_refusal: "hash" });
  assert.equal(writes(calls).length, 1);
  const late = world({ reports: [report({ nas_received_at: NOW.toISOString() })] });
  assert.equal((await call(late.d, "script-confirm", { request_id: 7, result: "refused", code: "hash", handoff_at: HANDOFF })).status, 409);
});

test("status answers live, withdrawn, expired, deleted and unknown", async () => {
  const { d, calls } = world({
    reports: [report({ request_id: 1, state: "fixed", closed_at: "2027-01-09T00:00:00Z" }),
      report({ request_id: 2, state: "withdrawn" }), report({ request_id: 3, state: "closed_no_fix" })],
    deletions: [4],
  });
  const { body } = await call(d, "script-status", { request_ids: [1, 2, 3, 4, 5] });
  assert.deepEqual(body.reports.map((r: { status: string }) => r.status), ["live", "withdrawn", "expired", "deleted", "unknown"]);
  assert.equal(body.reports[0].closed_at, "2027-01-09T00:00:00Z");
  assert.equal(writes(calls).length, 0);
});

test("a database failure is an error, never an answer the NAS could delete on", async () => {
  for (const fail of ["/script_reports?", "/script_report_deletions?"]) {
    const { d } = world({ fail });
    const res = await call(d, "script-status", { request_ids: [9] });
    assert.equal(res.status, 502);
    assert.equal(res.body.reports, undefined);
  }
  assert.equal((await call(world({ fail: "/object/sign/" }).d, "script-pending")).status, 502);
});

// A tiny stateful table for the purge flow, so a retry and a repeat see what the first call wrote.
function purgeWorld(row: Record<string, unknown>, mailOk = true) {
  const state: Record<string, unknown> = {
    request_id: 7, state: "scan_redo", handoff_at: HANDOFF, nas_received_at: HANDOFF, closed_at: NOW.toISOString(),
    delete_by: null, purge_requested_at: NOW.toISOString(), purged_at: null, email_outcome: "held",
    author_id: "u1", reject_reasons: ["personal_details"], enhancement_requests: { title: "Zorb" }, ...row,
  };
  const sent: { to: string; subject: string; text: string }[] = [];
  const messages: unknown[] = [];
  const fail = { once: "" };
  // What is really in storage, apart from the file rows; "stuck" refuses removal.
  const storage = { objects: ["p1.jpg"], stuck: false, listDown: false };
  const fetchFn = (async (input: string, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input));
    const method = init.method ?? "GET";
    if (fail.once && method === "PATCH" && String(init.body).includes(fail.once)) {
      fail.once = "";
      return new Response("no", { status: 500 });
    }
    let out: unknown = [];
    if (url.includes("/object/list/")) {
      if (storage.listDown) return new Response("no", { status: 500 });
      out = storage.objects.map((name) => ({ name }));
    } else if (url.endsWith("/object/script-reports") && method === "DELETE") {
      if (storage.stuck) return new Response("no", { status: 500 });
      storage.objects = [];
    } else if (url.includes("/auth/v1/admin/users/")) out = { email: "m@example.invalid" };
    else if (url.includes("/profiles?")) out = [{ display_name: "Ada" }];
    else if (url.includes("/request_messages")) messages.push(JSON.parse(String(init.body)));
    else if (url.includes("/script_report_files?")) out = [];
    else if (url.includes("/script_reports?") && url.includes("purged_at=is.null&limit")) {
      out = state.purge_requested_at && !state.purged_at ? [{ request_id: 7 }] : [];
    } else if (url.includes("/script_reports?") && url.includes("handoff_at=not.is.null&nas")) out = [];
    else if (url.includes("/script_reports?")) {
      const wanted = (!url.includes("purged_at=is.null") || !state.purged_at) &&
        (!url.includes("email_outcome=eq.held") || (state.email_outcome === "held" && state.state === "scan_redo" &&
          (state.reject_reasons as string[]).includes("personal_details")));
      if (method === "PATCH" && wanted) Object.assign(state, JSON.parse(String(init.body)));
      out = wanted ? [state] : [];
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  const d: InletDeps = {
    token: "t".repeat(64), supabaseUrl: "https://proj.supabase.co", serviceKey: "svc", fetchFn, now: () => NOW,
    scriptPublicKey: b64(fromHex(PUBLIC)),
    mail: async (to, subject, text) => {
      sent.push({ to, subject, text });
      return mailOk;
    },
  };
  return { d, state, sent, messages, fail, storage };
}

const PURGED = { request_id: 7, result: "purged" };

test("purge: listed and answered until confirmed, then one email, however often it is repeated", async () => {
  const w = purgeWorld({});
  assert.deepEqual((await call(w.d, "script-pending")).body.purge, [7]);
  assert.equal((await call(w.d, "script-status", { request_ids: [7] })).body.reports[0].status, "purge");
  assert.equal((await call(w.d, "script-confirm", { request_id: 7, result: "received" })).body.status, "purge");
  assert.equal(w.sent.length, 0, "no email before the pages are gone");

  for (let i = 0; i < 3; i++) assert.equal((await call(w.d, "script-confirm", PURGED)).body.status, "purged");
  assert.equal(w.sent.length, 1);
  assert.equal(w.messages.length, 1);
  assert.equal(w.state.email_outcome, "sent");
  assert.equal(w.state.purged_at, NOW.toISOString());
  assert.equal(w.sent[0].subject, "Your script report, number 7: please send it again");
  assert.match(w.sent[0].text, /Hello Ada[\s\S]*shows someone's personal details, so we have deleted[\s\S]*up to 7 days more/);
  assert.doesNotMatch(w.sent[0].text, /We will delete/);
  assert.deepEqual((await call(w.d, "script-pending")).body.purge, []);
});

test("purge: a website failure part way is finished by the NAS retry", async () => {
  for (const step of ["purged_at", "email_outcome"]) {
    const w = purgeWorld({});
    w.fail.once = step;
    assert.equal((await call(w.d, "script-confirm", PURGED)).status, 502);
    assert.equal(w.sent.length, 0);
    assert.equal((await call(w.d, "script-confirm", PURGED)).status, 200);
    assert.equal(w.sent.length, 1, step);
  }
});

test("purge: a failed email is left visible and never resent by a repeat", async () => {
  const w = purgeWorld({}, false);
  await call(w.d, "script-confirm", PURGED);
  await call(w.d, "script-confirm", PURGED);
  assert.equal(w.sent.length, 1);
  assert.equal(w.state.email_outcome, "failed");
});

test("purge: refused unless asked for; no email for other reasons", async () => {
  const unasked = purgeWorld({ purge_requested_at: null });
  assert.equal((await call(unasked.d, "script-confirm", PURGED)).status, 409);
  assert.equal(unasked.state.purged_at, null);
  const other = purgeWorld({ reject_reasons: ["other"] });
  assert.equal((await call(other.d, "script-confirm", PURGED)).status, 200);
  assert.equal(other.sent.length, 0);
});

test("purge: no purged_at and no email until the website copy is really gone, then one email on retry", async () => {
  const w = purgeWorld({});
  for (const broken of [{ stuck: true, listDown: false }, { stuck: false, listDown: true }]) {
    Object.assign(w.storage, broken);
    assert.equal((await call(w.d, "script-confirm", PURGED)).status, 502);
    assert.equal(w.state.purged_at, null);
    assert.equal(w.sent.length, 0);
  }
  Object.assign(w.storage, { stuck: false, listDown: false });
  assert.equal((await call(w.d, "script-confirm", PURGED)).body.status, "purged");
  assert.deepEqual(w.storage.objects, []);
  assert.equal(w.sent.length, 1);
});

test("status never removes the files of a report the NAS has not taken", async () => {
  const untaken = world({});
  await call(untaken.d, "script-status", { request_ids: [7] });
  assert.equal(untaken.calls.filter((c) => c.method === "DELETE").length, 0);
});

// Website copy with rows and objects that can each refuse to be deleted.
function takenWorld() {
  const site = { rows: ["a.jpg"], objects: ["a.jpg"], rowsStuck: false, objectsStuck: false };
  let takenAt: string | null = null;
  const fetchFn = (async (input: string, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input));
    const method = init.method ?? "GET";
    const no = () => new Response("no", { status: 500 });
    let out: unknown = [];
    if (url.includes("/object/list/")) {
      const top = JSON.parse(String(init.body)).prefix === "script";
      out = top ? (site.objects.length ? [{ name: "7" }] : []) : site.objects.map((name) => ({ name }));
    }
    else if (url.endsWith("/object/script-reports") && method === "DELETE") {
      if (site.objectsStuck) return no();
      site.objects = [];
    } else if (url.includes("/script_report_files?")) {
      if (method === "DELETE" && site.rowsStuck) return no();
      out = site.rows.map((n) => ({ request_id: 7, storage_path: `script/7/${n}` }));
      if (method === "DELETE") site.rows = [];
    } else if (url.includes("/script_reports?")) {
      if (method === "PATCH") takenAt = HANDOFF;
      out = [report({ nas_received_at: takenAt, state: takenAt ? "looking" : "received" })];
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  const d: InletDeps = {
    token: "t".repeat(64), supabaseUrl: "https://proj.supabase.co", serviceKey: "svc", fetchFn, now: () => NOW,
    scriptPublicKey: b64(fromHex(PUBLIC)),
  };
  return { d, site };
}

for (const stuck of ["rowsStuck", "objectsStuck"] as const) {
  test(`after receipt, a website delete that fails (${stuck}) is retried until nothing is left`, async () => {
    const w = takenWorld();
    w.site[stuck] = true;
    await call(w.d, "script-confirm", { request_id: 7, result: "received" });
    assert.equal(w.site.objects.length, 1);
    assert.equal((await call(w.d, "script-status", { request_ids: [7] })).status, 200);
    assert.equal(w.site.objects.length, 1);
    w.site[stuck] = false;
    await call(w.d, "script-status", { request_ids: [7] });
    assert.deepEqual([w.site.rows, w.site.objects], [[], []]);
  });
}

test("status with 200 reports and 20 unfinished copies: 5 a call, taken longest ago first, bounded calls, all done in the end", async () => {
  const ids = Array.from({ length: 200 }, (_, i) => i + 1);
  // Report 200 was taken first. 181 to 200 still have a copy; 181's rows are already gone.
  const folders = new Set(ids.slice(180));
  const taken = (id: number) => new Date(NOW.getTime() - id * 3_600_000).toISOString();
  const order: number[] = [];
  let calls = 0;
  const fetchFn = (async (input: string, init: RequestInit = {}) => {
    calls++;
    const url = decodeURIComponent(String(input));
    const sent = init.body ? JSON.parse(String(init.body)) : {};
    let out: unknown = [];
    if (url.includes("/object/list/")) {
      const id = Number(String(sent.prefix).split("/")[1]);
      out = sent.prefix === "script" ? [...folders].map((n) => ({ name: String(n) })) : folders.has(id) ? [{ name: "a.jpg" }] : [];
    } else if (url.endsWith("/object/script-reports")) {
      const id = Number(sent.prefixes[0].split("/")[1]);
      folders.delete(id);
      order.push(id);
    } else if (url.includes("/script_reports?")) {
      out = ids.map((request_id) => report({ request_id, nas_received_at: taken(request_id), state: "looking" }));
    }
    return new Response(JSON.stringify(out), { status: 200 });
  }) as unknown as typeof fetch;
  const { d } = world();
  const w = { ...d, fetchFn };
  for (const done of [5, 10, 15, 20, 20]) {
    calls = 0;
    const r = await call(w, "script-status", { request_ids: ids });
    assert.equal(r.body.reports.length, 200);
    assert.equal(order.length, done);
    assert.ok(calls <= 4 + 5 * 5, `${calls} calls`);
  }
  assert.deepEqual(order, ids.slice(180).reverse());
});

test("a failed look at the website copies never fails the status call and deletes nothing", async () => {
  const { d, calls } = world({ reports: [report({ nas_received_at: NOW.toISOString() })], fail: "/object/list/" });
  assert.equal((await call(d, "script-status", { request_ids: [7] })).status, 200);
  assert.equal(writes(calls).length, 0);
});
