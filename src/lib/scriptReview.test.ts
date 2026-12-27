import { test } from "node:test";
import assert from "node:assert/strict";
import { keyAction, memberStatus, NAS_REFUSAL_LINES, nextZoom, pageFlags, pageProblems, queueTab, reportProblems, type KeyContext } from "./scriptReview.ts";

const ctx: KeyContext = { inField: false, dialogOpen: false, enabled: true, zoomed: false, modifier: false };

test("shortcuts do nothing while typing, in a dialog, with a modifier or switched off", () => {
  for (const key of ["a", "r", "j", "?"]) {
    assert.equal(keyAction(key, { ...ctx, inField: true }), null);
    assert.equal(keyAction(key, { ...ctx, dialogOpen: true }), null);
    assert.equal(keyAction(key, { ...ctx, modifier: true }), null);
  }
  assert.equal(keyAction("a", { ...ctx, enabled: false }), null);
  assert.equal(keyAction("?", { ...ctx, enabled: false }), "help");
});

test("arrows turn pages only when the page is not zoomed", () => {
  assert.equal(keyAction("ArrowRight", ctx), "next-page");
  assert.equal(keyAction("ArrowRight", { ...ctx, zoomed: true }), null);
  assert.equal(keyAction("j", { ...ctx, zoomed: true }), "next-page");
  assert.equal(nextZoom(1), 1.5);
  assert.equal(nextZoom(4), 1);
});

test("queue tabs", () => {
  const r = { state: "received" as const, handoff_at: null, nas_received_at: null };
  assert.equal(queueTab(r), "look");
  assert.equal(queueTab({ ...r, handoff_at: "x" }), "waiting");
  assert.equal(queueTab({ ...r, state: "looking", handoff_at: "x", nas_received_at: "y" }), "nas");
  assert.equal(queueTab({ ...r, state: "withdrawn", nas_received_at: "y" }), "closed");
});

test("flags and problem chips", () => {
  const checks = { dark_area: { value: 1, flag: true }, blur: { value: 0, flag: false }, problems: ["speaker_names", "nonsense"] };
  assert.deepEqual(pageFlags(checks), ["Dark area"]);
  assert.deepEqual(pageProblems(checks), ["Speaker names"]);
  assert.deepEqual(reportProblems([{ page_checks: checks }, { page_checks: checks }]), ["Speaker names"]);
});

test("each NAS refusal code has its line", () => {
  assert.deepEqual(Object.keys(NAS_REFUSAL_LINES), ["hash", "type", "size", "image", "schema", "dimensions", "files"]);
});

test("member status names the version once fixed", () => {
  assert.equal(memberStatus("fixed", "4.13.0").label, "Fixed in version 4.13.0");
  assert.match(memberStatus("received", null).line, /waiting for a first look/);
});
