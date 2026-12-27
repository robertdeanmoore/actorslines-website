import { test } from "node:test";
import assert from "node:assert/strict";
import { supabaseSweepStore } from "./script_sweep_store.ts";
import { runScriptSweep } from "./script_sweep.ts";
import { fakeClient, has, type Handler } from "../submit-request-app/testing_fake.ts";

const NOW = Date.parse("2027-06-30T06:17:00Z");
const make = (handler?: Handler, storage?: Handler) => {
  const f = fakeClient(handler, storage);
  return { ...f, store: supabaseSweepStore(f.client, async () => true) };
};

test("candidates reads every page of both tables, past 1000 rows", async () => {
  const f = make((c) => {
    const range = c.filters.find((x) => x[0] === "range")!;
    const from = range[1] as number;
    const size = c.table === "script_reports" ? 1500 : 1001;
    return { data: Array.from({ length: Math.max(0, Math.min(1000, size - from)) },
      (_, i) => ({ request_id: from + i, state: "received", received_at: "2027-06-01T00:00:00Z" })) };
  });
  const rows = await f.store.candidates();
  assert.equal(rows.length, 1500);
  assert.equal(rows.filter((r) => r.has_files).length, 1001);
  assert.equal(f.calls.length, 4);
});

test("queue: every entry is removed, only those 3 hours old are forgotten", async () => {
  const at = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
  const f = make((c) => c.table === "script_file_deletions" && c.verb === "select"
    ? { data: [{ storage_path: "old", queued_at: at(4) }, { storage_path: "new", queued_at: at(1) }] } : undefined);
  const out = await runScriptSweep(f.store, NOW);
  assert.deepEqual(f.calls.find((c) => c.verb === "remove")!.values, ["old", "new"]);
  const ack = f.calls.find((c) => c.verb === "delete" && c.table === "script_file_deletions")!;
  assert.ok(has(ack, "in", "storage_path", ["old"]));
  assert.equal(out.errors, 0);
});

test("a failed removal is an error everywhere; stale uploads keep their rows", async () => {
  const rows: Handler = (c) => c.table === "script_report_files" ? { data: [{ storage_path: "script/5/a.jpg" }] } : undefined;
  const bad = make(rows, () => ({ error: {} }));
  assert.equal(await bad.store.deleteFiles(5), false);
  assert.equal(await bad.store.removeUploads(5), false);
  assert.equal(await bad.store.removeObjects(["x"]), false);
  const good = make(rows);
  assert.equal(await good.store.removeUploads(5), true);
  assert.deepEqual(good.trail(), ["select script_report_files", "remove script-reports"]);
});

test("currentState reads one report by number and reports a missing one as null", async () => {
  const f = make(() => ({ data: { state: "received" } }));
  assert.equal(await f.store.currentState(5), "received");
  assert.ok(has(f.calls[0], "eq", "request_id", 5));
  assert.equal(await make(() => ({ data: null })).store.currentState(5), null);
  await assert.rejects(() => make(() => ({ error: {} })).store.currentState(5));
});

