import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeTone, queueAddress, ADMIN_COLUMNS, adminRoute, gateState, canResend, loadScriptQueue, messageIsStale, needsYou, outcomeNotice, pagesGoneNote, keyAction, memberStatus, NAS_REFUSAL_LINES, nextZoom, pageFlags, pageProblems, queueTab, reportProblems, type KeyContext } from "./scriptReview.ts";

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

test("the screen says emailed only when the email was sent", () => {
  for (const email of [undefined, null, "failed", "held"]) assert.doesNotMatch(outcomeNotice({ email }), /emailed|email sent/i);
  assert.match(outcomeNotice({ email: "sent" }), /emailed/);
});

test("an edited message is stale once the reasons change", () => {
  assert.equal(messageIsStale(null, ["dark"]), false);
  assert.equal(messageIsStale(["dark"], ["dark"]), false);
  assert.equal(messageIsStale(["dark"], ["dark", "blur"]), true);
  assert.equal(messageIsStale(["dark"], ["blur"]), true);
});

test("'Pages deleted.' is claimed only when no copy is left", () => {
  const base = { nas_received_at: null, purge_requested_at: null, purged_at: null, delete_by: "2027-04-01T00:00:00Z" };
  assert.equal(pagesGoneNote(base), "Pages deleted.");
  const onNas = { ...base, nas_received_at: "2027-01-01T00:00:00Z" };
  assert.doesNotMatch(pagesGoneNote(onNas), /^Pages deleted/);
  assert.match(pagesGoneNote({ ...onNas, purge_requested_at: "x" }), /Waiting for our server/);
  assert.equal(pagesGoneNote({ ...onNas, purge_requested_at: "x", purged_at: "y" }), "Pages deleted.");
});

test("needs you: failed or unsent emails and fixes not sent; never withdrawn or waiting for our server", () => {
  const r = { state: "scan_redo" as const, email_outcome: "sent", purge_requested_at: null, pending_outcome: null };
  assert.equal(needsYou(r), false);
  assert.equal(needsYou({ ...r, email_outcome: "failed" }), true);
  assert.equal(needsYou({ ...r, email_outcome: "held" }), true);
  assert.equal(needsYou({ ...r, email_outcome: "held", purge_requested_at: "x" }), false);
  assert.equal(needsYou({ ...r, state: "looking", email_outcome: "held", pending_outcome: "fixed" }), true);
  assert.equal(needsYou({ ...r, state: "withdrawn", email_outcome: "failed" }), false);
  assert.equal(canResend({ state: "withdrawn", email_outcome: "failed" }), false);
  assert.equal(canResend({ state: "scan_redo", email_outcome: "failed" }), true);
});

test("before the migrations are applied the queue load reports a failure and never throws", async () => {
  const missing = { data: null, error: { code: "42P01" } };
  const client = { from: () => ({ select: () => Object.assign(Promise.resolve(missing), { order: async () => missing }) }) };
  const got = await loadScriptQueue(client, async () => ({ data: null, error: "not found" }));
  assert.deepEqual(got, { rows: [], failed: true });
});

test("the admin column list is exactly what the screens read, purged_at included", () => {
  assert.deepEqual(ADMIN_COLUMNS.split(", ").sort(), [
    "delete_by", "edition", "email_outcome", "email_received", "flag_count", "handoff_at", "nas_received_at",
    "page_count", "purge_requested_at", "purged_at", "received_at", "reject_reasons", "released_version",
    "request_id", "state",
  ]);
});

test("a request with no visible row is not treated as an ordinary one", () => {
  // 0056 hides script requests from a session without the second factor: no row, no error.
  assert.equal(adminRoute({ data: null, error: null }), "hidden");
  assert.equal(adminRoute({ data: null, error: { code: "XX000" } }), "failed");
  assert.equal(adminRoute({ data: { kind: "script" }, error: null }), "script");
  for (const kind of ["support", "enhancement", null]) assert.equal(adminRoute({ data: { kind }, error: null }), "ordinary");
});

test("a failed second-factor check is a failure to retry, not 'turn on two-step sign-in'", () => {
  assert.equal(gateState({ data: null, error: {} }), "failed");
  assert.equal(gateState({ data: null, error: null }), "failed");
  assert.equal(gateState({ data: { currentLevel: "aal2", nextLevel: "aal2" }, error: null }), "ok");
  assert.equal(gateState({ data: { currentLevel: "aal1", nextLevel: "aal2" }, error: null }), "code");
  assert.equal(gateState({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }), "enrol");
});

test("the queue link goes back to the filter it was left on", () => {
  assert.equal(queueAddress("kind=script&tab=needs"), "/admin?kind=script&tab=needs");
  assert.equal(queueAddress("kind=script&tab=nas"), "/admin?kind=script&tab=nas");
  assert.equal(queueAddress(""), "/admin"); // the "All" list
  assert.equal(queueAddress("kind=support"), "/admin?kind=support");
  assert.equal(queueAddress(null), "/admin?kind=script"); // opened by a direct link
  assert.equal(queueAddress("kind=script&tab=zz&next=//elsewhere.invalid"), "/admin?kind=script");
});

test("a result whose email failed is an error, not a success", () => {
  assert.equal(noticeTone({ email: "failed" }), "error");
  for (const email of ["sent", "held", undefined]) assert.equal(noticeTone({ email }), "success");
});
