import { test } from "node:test";
import assert from "node:assert/strict";
import { closedNoFixEmail, runScriptSweep, sweepAction, type SweepRow, type SweepStore } from "./script_sweep.ts";

const NOW = Date.parse("2027-06-30T06:17:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const row = (days: number, state = "received", has_files = true, id = 1): SweepRow =>
  ({ request_id: id, state, received_at: ago(days), has_files });

test("website files go before day 180 whatever the state", () => {
  assert.equal(sweepAction(row(177), NOW), null);
  for (const state of ["received", "looking"]) {
    assert.equal(sweepAction(row(178, state), NOW)?.close, true, state);
  }
  for (const state of ["fixed", "scan_redo", "cannot_support", "withdrawn", "closed_no_fix"]) {
    assert.deepEqual(sweepAction(row(178, state), NOW), { requestId: 1, close: false, notify: false }, state);
  }
  assert.equal(sweepAction(row(200, "looking", false), NOW)?.close, true, "closes even when the files have gone");
  assert.equal(sweepAction(row(200, "withdrawn", false), NOW), null);
});

test("an unfinished upload loses its files after a day and is closed after 7 days, without an email", () => {
  assert.equal(sweepAction(row(0.5, "uploading"), NOW), null);
  assert.deepEqual(sweepAction(row(6, "uploading"), NOW), { requestId: 1, close: false, notify: false, uploadsOnly: true });
  assert.equal(sweepAction(row(178, "uploading"), NOW)?.close, true);
  assert.deepEqual(sweepAction(row(7, "uploading"), NOW), { requestId: 1, close: true, notify: false });
});

function fake(rows: SweepRow[], opts: { removeFails?: boolean; deleteFails?: boolean; stateNow?: string } = {}) {
  const calls: string[] = [];
  let queue = [{ path: "script/1/a.jpg", queuedAt: ago(1) }];
  const store: SweepStore = {
    candidates: async () => rows,
    deleteFiles: async (id) => { calls.push(`delete ${id}`); return !opts.deleteFails; },
    removeUploads: async (id) => { calls.push(`uploads ${id}`); return true; },
    currentState: async (id) => opts.stateNow ?? rows.find((r) => r.request_id === id)?.state ?? null,
    closeNoFix: async (id) => { calls.push(`close ${id}`); return true; },
    notifyClosed: async (id) => { calls.push(`email ${id}`); return true; },
    queuedPaths: async () => queue,
    removeObjects: async () => !opts.removeFails,
    ackPaths: async (p) => { calls.push(`ack ${p.length}`); queue = []; return true; },
    purgeDeletionRecords: async (before) => { calls.push(`purge ${before.slice(0, 10)}`); return true; },
  };
  return { store, calls };
}

test("sweep deletes, closes, emails, drains the queue and purges year-old records", async () => {
  const f = fake([row(179, "looking", true, 4), row(10, "received", true, 5)]);
  const out = await runScriptSweep(f.store, NOW);
  assert.deepEqual(f.calls, ["delete 4", "close 4", "email 4", "ack 1", "purge 2026-06-30"]);
  assert.deepEqual(out, { closed: 1, cleared: 1, uploadsCleared: 0, emailed: 1, filesRemoved: 1, errors: 0 });
});

test("a failed removal is not acknowledged and a failed delete does not close the report", async () => {
  const f = fake([row(179, "looking", true, 4)], { removeFails: true, deleteFails: true });
  const out = await runScriptSweep(f.store, NOW);
  assert.deepEqual(f.calls, ["delete 4", "purge 2026-06-30"]);
  assert.equal(out.errors, 2);
});

test("no script title in the subject line", () => {
  const m = closedNoFixEmail("Sam", 9, "A Secret Play");
  assert.ok(!m.subject.includes("Secret"));
  assert.ok(m.text.includes("A Secret Play"));
});

test("one-day clean-up re-reads the state: a report completed during the run keeps its files", async () => {
  const stale = fake([row(2, "uploading", true, 4)]);
  await runScriptSweep(stale.store, NOW);
  assert.ok(stale.calls.includes("uploads 4"));
  const finished = fake([row(2, "uploading", true, 4)], { stateNow: "received" });
  const out = await runScriptSweep(finished.store, NOW);
  assert.ok(!finished.calls.includes("uploads 4"));
  assert.equal(out.errors, 0);
});

