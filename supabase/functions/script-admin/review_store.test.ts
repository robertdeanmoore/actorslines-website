// The adapter against a recording stand-in for the service client: which table, filters and storage calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { supabaseReviewStore } from "./review_store.ts";

type Call = { target: string; ops: unknown[][] };
type Result = { data?: unknown; error?: { code?: string } | null };

function fake(answer: (c: Call) => Result | undefined = () => undefined) {
  const calls: Call[] = [];
  const done = (c: Call): Result => { calls.push(c); return { data: [], error: null, ...answer(c) }; };
  const from = (table: string) => {
    const call: Call = { target: table, ops: [] };
    const q: Record<string, unknown> = new Proxy({}, {
      get: (_t, name: string) => name === "then"
        ? (ok: (r: Result) => unknown, no: (e: unknown) => unknown) => new Promise<Result>((r) => r(done(call))).then(ok, no)
        : (...args: unknown[]) => { call.ops.push([name, ...args]); return q; },
    });
    return q;
  };
  const client = {
    from,
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => done({ target: bucket, ops: [["remove", paths]] }),
        list: async (prefix: string) => done({ target: bucket, ops: [["list", prefix]] }),
        createSignedUrls: async (paths: string[], seconds: number) => done({ target: bucket, ops: [["sign", paths, seconds]] }),
      }),
    },
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@example.invalid` } } }) } },
  };
  return { store: supabaseReviewStore(client), calls };
}
const has = (c: Call, ...op: unknown[]) => c.ops.some((o) => JSON.stringify(o) === JSON.stringify(op));

test("find names its columns and flattens the title; no row is null", async () => {
  const f = fake(() => ({ data: { request_id: 41, enhancement_requests: { title: "Made up" } } }));
  assert.equal((await f.store.find(41))!.title, "Made up");
  const select = String(f.calls[0].ops[0][1]);
  for (const column of ["pending_outcome", "purge_requested_at", "purged_at", "held_email"]) assert.ok(select.includes(column), column);
  assert.equal(await fake(() => ({ data: null })).store.find(41), null);
});

test("change writes every guard as a filter and is true only for one changed row", async () => {
  const f = fake(() => ({ data: [{ request_id: 41 }] }));
  assert.equal(await f.store.change(41, { states: ["received"], handoff: "none", purge: "none" }, { handoff_at: "t" }), true);
  const c = f.calls[0];
  assert.ok(has(c, "eq", "request_id", 41));
  assert.ok(has(c, "in", "state", ["received"]));
  assert.ok(has(c, "is", "handoff_at", null));
  assert.ok(has(c, "is", "purge_requested_at", null));

  const g = fake(() => ({ data: [] }));
  assert.equal(await g.store.change(41, { states: ["looking"], handoff: "set", nas: "set", pending: "fixed", email: "held" }, {}), false);
  const d = g.calls[0];
  for (const column of ["handoff_at", "nas_received_at"]) {
    assert.ok(has(d, "not", column, "is", null), column);
  }
  assert.ok(has(d, "eq", "pending_outcome", "fixed"));
  assert.ok(has(d, "eq", "email_outcome", "held"));
});

test("a database error is thrown, never read as 'nothing'", async () => {
  const f = fake(() => ({ error: { code: "x" } }));
  await assert.rejects(() => f.store.find(41));
  await assert.rejects(() => f.store.held());
  await assert.rejects(() => f.store.change(41, { states: ["received"] }, {}));
  assert.equal(await f.store.closeRequest(41), false);
  assert.equal(await f.store.addSystemMessage(41, "x"), false);
});

const files = (c: Call) => c.target === "script_report_files" && c.ops[0][0] === "select"
  ? { data: [{ page_no: 3, role: "page", storage_path: "script/41/a.jpg" }] } : undefined;

/** A storage folder that empties when "remove" works. */
function storage(opts: { removeFails?: boolean; stays?: boolean; rows?: boolean } = {}) {
  let objects = ["a.jpg"];
  return fake((c) => {
    if (c.target === "script_report_files") return opts.rows === false ? undefined : files(c);
    if (c.ops[0][0] === "list") return { data: objects.map((name) => ({ name })) };
    if (opts.removeFails) return { error: {} };
    if (!opts.stays) objects = [];
    return undefined;
  });
}
const steps = (calls: Call[]) => calls.map((c) => `${c.ops[0][0]} ${c.target}`);

test("deleteFiles removes the objects, checks the folder is empty, then drops the rows", async () => {
  const good = storage();
  assert.equal(await good.store.deleteFiles(41), true);
  assert.deepEqual(steps(good.calls), ["select script_report_files", "list script-reports", "remove script-reports",
    "list script-reports", "delete script_report_files"]);
  for (const opts of [{ removeFails: true }, { stays: true }]) {
    const bad = storage(opts);
    assert.equal(await bad.store.deleteFiles(41), false);
    assert.ok(!bad.calls.some((c) => c.ops[0][0] === "delete"));
  }
});

test("deleteFiles still removes an object whose row is already gone", async () => {
  const f = storage({ rows: false });
  assert.equal(await f.store.deleteFiles(41), true);
  assert.ok(has(f.calls.find((c) => c.ops[0][0] === "remove")!, "remove", ["script/41/a.jpg"]));
});

test("held reads the unsent outcomes and the NAS refusals", async () => {
  const f = fake();
  await f.store.held();
  assert.ok(String(f.calls[0].ops[0][1]).includes("nas_refusal"));
  assert.ok(has(f.calls[0], "or", "pending_outcome.not.is.null,nas_refusal.not.is.null"));
});

test("links are signed for the given time and errors for single files are left out", async () => {
  const f = fake(() => ({ data: [{ path: "a", signedUrl: "https://l.invalid/a" }, { path: "b", signedUrl: "" }] }));
  const links = await f.store.signedLinks(["a", "b"], 300);
  assert.deepEqual([...links], [["a", "https://l.invalid/a"]]);
  assert.ok(has(f.calls[0], "sign", ["a", "b"], 300));
  assert.equal((await fake().store.signedLinks([], 300)).size, 0);
});

test("member gives the address and name; system messages only, newest first", async () => {
  const f = fake((c) => c.target === "profiles" ? { data: null } : { data: [{ body: "new" }, { body: "old" }] });
  assert.deepEqual(await f.store.member("alice"), { email: "alice@example.invalid", name: "there" });
  assert.deepEqual(await f.store.systemMessages(41), ["new", "old"]);
  const q = f.calls.find((c) => c.target === "request_messages")!;
  assert.ok(has(q, "eq", "author_kind", "system"));
  assert.ok(has(q, "order", "created_at", { ascending: false }));
});
