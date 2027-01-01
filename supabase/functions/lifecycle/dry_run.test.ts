// Runs the real index.ts with a stand-in Supabase client that has work waiting for every step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fakeClient, type Call } from "../submit-request-app/testing_fake.ts";
import { isLiveRun, readOnlyClient } from "./dry_run.ts";
import { runInactivity, type InactiveRow } from "./inactivity.ts";

registerHooks({
  resolve: (specifier, context, next) => specifier.startsWith("jsr:@supabase/supabase-js")
    ? { url: "data:text/javascript,export const createClient = (...a) => globalThis.__lifecycleClient(...a);", shortCircuit: true }
    : next(specifier, context),
});

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days: number) => ago(-days);
const EMAIL = "someone@example.invalid";
const ID = /user-|lic-|7\d\d\d/;

let handler: (req: Request) => Promise<Response>;
const g = globalThis as unknown as Record<string, unknown>;
g.Deno = {
  env: { get: (k: string) => k === "MAIL_FROM" ? undefined : k === "LIFECYCLE_SECRET" ? "right-secret" : "x" },
  serve: (h: typeof handler) => { handler = h; },
};
let mails = 0;
let subjects: string[] = [];
g.fetch = async (_url: string, init: RequestInit) => {
  mails++;
  subjects.push(JSON.parse(String(init.body)).subject);
  return new Response("{}");
};
let licences: Record<string, unknown>[] | null = null;

const licence = (id: string, product_code: string, left: number, total: number) => ({
  id, user_id: `user-${id}`, product_code, starts_at: ago(total - left), ends_at: ahead(left), warned_1mo_at: null, warned_1wk_at: null,
});
const profile = (n: number, w1: number | null, w2: number | null, exempt = false): InactiveRow => ({
  id: `user-${n}`, last_seen_at: ago(220), exempt,
  inactivity_warned_1_at: w1 === null ? null : ago(w1), inactivity_warned_2_at: w2 === null ? null : ago(w2),
});
const report = (request_id: number, state: string, days: number) => ({ request_id, state, received_at: ago(days) });

function answer(c: Call): { data?: unknown; count?: number } | undefined {
  const filter = (name: string) => c.filters.filter((f) => f[0] === name);
  if (c.verb === "delete" && c.table === "script_report_files") return { data: [{ storage_path: "script/7001/a.jpg" }] };
  if (c.verb === "rpc") {
    switch (c.table) {
      case "lifecycle_has_active_licence": return { data: false };
      case "purge_beta_data": return { data: { rejected_applications: 2, attachments: 1 } };
      case "attachment_deletions_batch": return { data: ["a", "b", "c"] };
      case "purge_notify_signups": return { data: 1 };
      case "retry_trial_check_failed": return { data: { granted: 1 } };
      default: return { data: 0 };
    }
  }
  if (c.verb !== "select") return undefined;
  switch (c.table) {
    case "licences":
      if (filter("eq").some((f) => f[1] === "product_code")) return { data: [{ id: "lic-c" }, { id: "lic-d" }] };
      if (licences) return { data: licences };
      return { data: [licence("lic-c", "comp_rolling", 5, 365), licence("lic-m", "unlimited_6mo", 25, 180),
        licence("lic-w", "single_play_6mo", 5, 20)] };
    case "script_reports":
      if (c.filters.some((f) => f[0] === "select" && f[1] === "state")) return { data: { state: "uploading" } };
      return { data: [report(7001, "received", 179), report(7002, "uploading", 2), report(7003, "withdrawn", 3)] };
    case "script_report_files":
      return { data: [{ request_id: 7001, storage_path: "p1" }, { request_id: 7002, storage_path: "p2" }, { request_id: 7003, storage_path: "p3" }] };
    case "script_file_deletions": return { data: [{ storage_path: "q1", queued_at: ago(1) }, { storage_path: "q2", queued_at: ago(1) }] };
    case "script_report_deletions": return { count: 4 };
    case "enhancement_requests": return { data: { title: "Made Up", author_id: "user-9" } };
    case "profiles": return { data: { display_name: "Sam" } };
  }
  return undefined;
}

let calls: Call[] = [];
let accountsDeleted: string[] = [];
g.__lifecycleClient = () => {
  const f = fakeClient(answer);
  calls = f.calls;
  const rows = [profile(1, null, null), profile(2, 15, null), profile(3, 40, 15), profile(4, 40, 15, true)];
  const rpc = (name: string, args: unknown) => name === "lifecycle_inactive_profiles"
    ? { range: async () => { calls.push({ table: name, verb: "rpc", values: args, filters: [] }); return { data: rows, error: null }; } }
    : f.client.rpc(name, args);
  return {
    ...f.client, rpc,
    auth: { admin: {
      getUserById: async () => ({ data: { user: { email: EMAIL } } }),
      deleteUser: async (id: string) => { accountsDeleted.push(id); return { error: null }; },
    } },
  };
};
const entry = "./index.ts"; // not a literal, so a type check does not follow into the Deno-only file
await import(entry);

async function run(query: string, secret = "right-secret") {
  mails = 0; subjects = []; calls = []; accountsDeleted = [];
  const lines: string[] = [];
  const real = { log: console.log, error: console.error };
  console.log = console.error = (...a: unknown[]) => { lines.push(a.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(" ")); };
  try {
    const r = await handler(new Request(`https://p.invalid/functions/v1/lifecycle${query}`, { method: "POST", headers: { "x-lifecycle-secret": secret } }));
    const text = await r.text();
    return { status: r.status, text, body: r.status === 200 ? JSON.parse(text) as Record<string, unknown> : {}, log: lines.join("\n") };
  } finally { Object.assign(console, real); }
}
const READS = new Set(["lifecycle_inactive_profiles", "lifecycle_has_active_licence", "attachment_deletions_batch", "purge_beta_data"]);
const acts = () => calls.filter((c) => c.verb !== "select" && !(c.verb === "rpc" && READS.has(c.table) &&
  (c.table !== "purge_beta_data" || (c.values as { p_dry_run?: boolean }).p_dry_run === true)));

const DRY_QUERIES = ["?dry_run=1", "?dry_run=0", "?dry_run", "?run=Live", "?run=LIVE", "?run=liv", "?run=true", "?run=", "?Run=live", "?runs=live",
  "?run=live&dry_run=1", "?dry_run=1&run=live", "?run=live&run=live", "?run=dry", "?run=live%20", "?live"];

test("?dry_run=1 or any unknown query: every step counts, nothing is written, deleted or sent", async () => {
  for (const q of DRY_QUERIES) {
    const r = await run(q);
    assert.equal(r.status, 200, q);
    assert.deepEqual(acts(), [], `${q}: no write, delete, storage removal or acting database function`);
    assert.equal(mails, 0, q);
    assert.deepEqual(accountsDeleted, [], q);
    assert.deepEqual(r.body, {
      mode: "DRY RUN: nothing was sent, changed or deleted",
      warned1: 1, warned2: 1, deleted: 1, errors: 0, inactivityExempt: 1,
      compExtended: 2, compErrors: 0,
      licence1moWarned: 1, licence1wkWarned: 1, licenceWarnErrors: 0,
      notifyPurged: "not run", notifyPurgeErrors: 0,
      trialMaintenance: "not run",
      usagePurged: "not run", usagePurgeErrors: 0,
      scriptSweep: { closed: 1, cleared: 2, uploadsCleared: 1, emailed: 1, filesRemoved: 2, errors: 0, deletionRecords: 4 },
      betaPurged: { rejected_applications: 2, pending_applications: 0, withdrawn_applications: 0, approved_no_account_applications: 0, attachments: 1 },
      attachmentFilesRemoved: 3, betaPurgeErrors: 0,
    }, q);
  }
});

test("dry run: counts only in the answer and the log, no email address and no id", async () => {
  const r = await run("?dry_run=1");
  for (const text of [r.text, r.log]) {
    assert.ok(!text.includes("@"));
    assert.doesNotMatch(text, ID);
    assert.match(text, /DRY RUN/);
  }
});

for (const query of ["", "?run=live"]) test(`the same waiting work is really done with "${query}", with the same counts`, async () => {
  const dry = (await run("?dry_run=1")).body;
  const r = await run(query);
  assert.equal(r.body.mode, "LIVE");
  for (const k of ["warned1", "warned2", "deleted", "inactivityExempt", "compExtended", "attachmentFilesRemoved", "betaPurged"]) {
    assert.deepEqual(r.body[k], dry[k], k);
  }
  assert.deepEqual(accountsDeleted, ["user-3"]);
  assert.ok(mails > 0);
  const done = new Set(acts().map((c) => `${c.verb} ${c.table}`));
  for (const a of ["update licences", "update profiles", "delete script_report_files", "update script_reports", "insert request_messages",
    "remove script-reports", "remove request-attachments", "delete script_file_deletions", "delete script_report_deletions",
    "rpc purge_notify_signups", "rpc purge_usage_data", "rpc purge_beta_data", "rpc attachment_deletions_ack",
    "rpc retry_trial_check_failed", "rpc purge_trial_check_failed", "rpc purge_trial_used"]) {
    assert.ok(done.has(a), a);
  }
});

test("the secret is still required, live or dry", async () => {
  for (const q of ["", "?run=live", "?dry_run=1"]) {
    assert.equal((await run(q, "wrong")).status, 403);
    assert.equal(calls.length + mails, 0);
  }
});

test("only no query or the exact query is live", () => {
  for (const q of ["", "?run=live"]) assert.ok(isLiveRun(`https://p.invalid/functions/v1/lifecycle${q}`), q);
  for (const q of DRY_QUERIES) assert.ok(!isLiveRun(`https://p.invalid/functions/v1/lifecycle${q}`), q);
});

test("the stand-in refuses anything it does not know", async () => {
  let reached = 0;
  const c = readOnlyClient({ rpc: async () => { reached++; return { data: 1, error: null }; } });
  assert.equal((await c.rpc("some_new_purge", {})).error.code, "dry_run");
  assert.equal((await c.rpc("purge_beta_data", { p_dry_run: false })).error.code, "dry_run");
  assert.equal((await c.rpc("purge_beta_data")).error.code, "dry_run");
  assert.equal(reached, 0);
  assert.throws(() => c.functions.invoke("x"));
});

test("after a long pause no account skips a warning: two emails, each at least 14 days before the next step", async () => {
  const start = Date.parse("2027-03-01T06:17:00Z");
  for (const [w1, w2] of [[null, null], [20, null], [1, null]] as (number | null)[][]) {
    const at = (d: number | null) => d === null ? null : new Date(start - d * DAY).toISOString();
    const p: InactiveRow = { id: "u", last_seen_at: at(400)!, exempt: false, inactivity_warned_1_at: at(w1), inactivity_warned_2_at: at(w2) };
    const events: { day: number; what: string }[] = [];
    let gone = false;
    for (let day = 0; day <= 60 && !gone; day++) {
      await runInactivity({
        now: start + day * DAY,
        listInactive: async () => ({ data: [{ ...p }], error: null }),
        hasActiveLicence: async () => ({ data: false, error: null }),
        getEmail: async () => EMAIL,
        sendEmail: async (_to, subject) => { events.push({ day, what: subject.startsWith("Final") ? "warn2" : "warn1" }); return true; },
        updateProfile: async (_id, patch) => { Object.assign(p, patch); return true; },
        deleteUser: async () => { events.push({ day, what: "delete" }); gone = true; return true; },
      }, { warned1: 0, warned2: 0, deleted: 0, errors: 0, inactivityExempt: 0 });
    }
    const day = (what: string) => events.find((e) => e.what === what)?.day;
    const first = w1 === null ? day("warn1")! : -w1;
    assert.deepEqual(events.map((e) => e.what), w1 === null ? ["warn1", "warn2", "delete"] : ["warn2", "delete"]);
    assert.ok(day("warn2")! - first >= 14, "14 days between the warnings");
    assert.ok(day("delete")! - day("warn2")! >= 14, "14 days from the final warning to deletion");
  }
});

test("a licence with 7 days or less left gets the week notice, never the month one, even if the month one was missed", async () => {
  const MONTH = "Your Actors Lines licence renews in about a month";
  const WEEK = "Your Actors Lines licence expires in about a week";
  for (const [left, stamps, want] of [
    [25, {}, [MONTH]], [8, {}, [MONTH]], [6.9, {}, [WEEK]], [3, {}, [WEEK]], [0.5, {}, [WEEK]],
    [3, { warned_1mo_at: ago(20) }, [WEEK]], [3, { warned_1wk_at: ago(1) }, []],
  ] as [number, Record<string, string>, string[]][]) {
    licences = [{ ...licence("lic-m", "unlimited_6mo", left, 180), ...stamps }];
    await run("");
    assert.deepEqual(subjects.filter((x) => x.includes("licence")), want, `${left} days left`);
  }
  licences = null;
});
