import { test } from "node:test";
import assert from "node:assert/strict";
import { supabaseScriptStore } from "./script_store.ts";
import { fakeClient, has, type Handler } from "./testing_fake.ts";

const make = (handler?: Handler, storage?: Handler) => {
  const f = fakeClient(handler, storage);
  return { ...f, store: supabaseScriptStore(f.client, "https://p.invalid", "key") };
};
const report = {
  clientReportId: "c", title: "It", edition: null, description: "d".repeat(12), consentVersion: "script-report-1",
  consentAt: "2027-01-01T00:00:00Z", appVersion: null, deviceModel: null, androidSdk: null,
  pages: [{ pageNo: 1, printedPage: null, checks: {} }],
  files: [{ role: "page" as const, pageNo: 1, mime: "image/jpeg", size: 9 }],
};
const create = (s: ReturnType<typeof make>["store"]) =>
  s.create("u", report, { flagCount: 0, worstPage: 1 }, (id) => `script/${id}/a.jpg`);
const insertFails = (table: string, code: string): Handler => (c) =>
  c.verb === "insert" && c.table === table ? { error: { code } }
    : c.table === "enhancement_requests" && c.verb === "insert" ? { data: { id: 5 } } : undefined;

test("create: any failed child insert undoes the request; duplicate and limit are told apart", async () => {
  for (const [table, code, want] of [
    ["script_reports", "23505", "duplicate"], ["script_reports", "SR001", "limit"], ["script_reports", "XX000", null],
    ["script_report_pages", "XX000", null], ["script_report_files", "XX000", null],
  ] as const) {
    const f = make(insertFails(table, code));
    assert.equal(await create(f.store), want, `${table} ${code}`);
    const last = f.calls.at(-1)!;
    assert.equal(`${last.verb} ${last.table}`, "delete enhancement_requests");
    assert.ok(has(last, "eq", "id", 5));
  }
  const good = make(insertFails("none", ""));
  assert.equal(await create(good.store), 5);
  assert.ok(!good.trail().some((t) => t.startsWith("delete")));
});

test("markReceived changes an uploading report once", async () => {
  let state = "uploading";
  const f = make((c) => {
    if (c.table !== "script_reports") return undefined;
    assert.ok(has(c, "eq", "state", "uploading"), "guarded update");
    const rows = state === "uploading" ? [{ request_id: 5 }] : [];
    state = "received";
    return { data: rows };
  });
  assert.equal(await f.store.markReceived(5), true);
  assert.equal(await f.store.markReceived(5), false);
  assert.equal(f.trail().filter((t) => t === "update enhancement_requests").length, 1);
});

test("withdraw: description first, then page rows, then the report; stops at the first failure", async () => {
  const f = make();
  assert.equal(await f.store.withdraw(5), true);
  assert.deepEqual(f.trail(), ["update enhancement_requests", "delete script_report_pages", "update script_reports"]);
  assert.deepEqual(f.calls[0].values, { goal: "Withdrawn by the member.", status: "closed" });
  assert.equal((f.calls[2].values as { handoff_at: unknown }).handoff_at, null);
  assert.equal((f.calls[2].values as { held_email: unknown }).held_email, null);
  const broken = make((c) => c.table === "enhancement_requests" ? { error: { code: "XX000" } } : undefined);
  assert.equal(await broken.store.withdraw(5), false);
  assert.equal(broken.calls.length, 1);
});

test("deleteFiles removes now and leaves the queue entry; a failed removal is reported", async () => {
  const rows: Handler = (c) => c.table === "script_report_files" ? { data: [{ storage_path: "script/5/a.jpg" }] } : undefined;
  const ok = make(rows);
  assert.equal(await ok.store.deleteFiles(5), true);
  assert.deepEqual(ok.trail(), ["delete script_report_files", "remove script-reports"]);
  assert.equal(await make(rows, () => ({ error: {} })).store.deleteFiles(5), false);
});

test("sizes and load are read from storage and the database function; errors never read as zero", async () => {
  const f = make(undefined, () => ({ data: [{ name: "a.jpg", metadata: { size: 7 } }] }));
  assert.deepEqual([...await f.store.objectSizes(5)], [["script/5/a.jpg", 7]]);
  await assert.rejects(() => make(undefined, () => ({ error: {} })).store.objectSizes(5));
  const load = make(() => ({ data: [{ total_bytes: "10", user_bytes: "4" }] }));
  assert.deepEqual(await load.store.waitingLoad("u"), { totalBytes: 10, userBytes: 4 });
  await assert.rejects(() => make().store.waitingLoad("u"));
  await assert.rejects(() => make(() => ({ error: {} })).store.waitingLoad("u"));
});

test("listOwn always filters on the author and returns the title flat", async () => {
  const f = make(() => ({ data: [{ request_id: 5, state: "received", enhancement_requests: { title: "It" } }] }));
  assert.deepEqual(await f.store.listOwn("u"), [{ request_id: 5, state: "received", title: "It" }]);
  assert.ok(has(f.calls[0], "eq", "author_id", "u"));
  const columns = String(f.calls[0].filters.find((x) => x[0] === "select")![1]);
  assert.ok(!/pending_outcome|fixed_in_version/.test(columns), "no held outcome");
});

