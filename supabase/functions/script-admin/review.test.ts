// Synthetic data only. No network, no database, no email: the store and the mail are fakes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { brevoMail } from "./mail.ts";
import { ACTIONS, LINK_SECONDS, runReview, type Caller, type Deps, type ReviewReport, type ReviewStore } from "./review.ts";
import { defaultMessage, deleteByAfterClose, longDate, OUTCOME_MARKER, outcomeEmail, outcomeFor, REASONS } from "./review_rules.ts";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const ADMIN: Caller = { signedIn: true, adminAal2: true };
const TITLE = "The Made Up Play";

function fake(over: Partial<ReviewReport> = {}, opts: { mailFails?: boolean; deleteFails?: boolean; threadFails?: boolean } = {}) {
  const report: ReviewReport = {
    request_id: 41, author_id: "alice", state: "received", title: TITLE, received_at: "2027-01-08T12:00:00Z",
    handoff_at: null, nas_received_at: null, pending_outcome: null, fixed_in_version: null, email_outcome: "none",
    reject_reasons: [], purge_requested_at: null, purged_at: null, held_email: null, ...over,
  };
  let files = [
    { page_no: 3, role: "page", storage_path: "script/41/a.jpg" },
    { page_no: 3, role: "preview", storage_path: "script/41/b.jpg" },
    { page_no: null as number | null, role: "bundle", storage_path: "script/41/c.json" },
  ];
  const calls: string[] = [];
  const mails: { to: string; subject: string; text: string }[] = [];
  const thread: string[] = [];
  const flags = { ...opts };
  let requestClosed = false;
  let signedFor = 0;
  let handoffs = 0;
  const store: ReviewStore = {
    held: async () => report.pending_outcome
      ? [{ request_id: 41, pending_outcome: report.pending_outcome, fixed_in_version: report.fixed_in_version, nas_refusal: null }] : [],
    find: async (id) => { calls.push("find"); return id === 41 ? { ...report } : null; },
    change: async (_id, g, patch) => {
      calls.push("change");
      if (!g.states.includes(report.state)) return false;
      if (g.handoff === "none" && report.handoff_at) return false;
      if (g.handoff === "set" && !report.handoff_at) return false;
      if (g.nas === "set" && !report.nas_received_at) return false;
      if (g.pending && report.pending_outcome !== g.pending) return false;
      if (g.purge === "none" && report.purge_requested_at) return false;
      if (g.email === "held" && report.email_outcome !== "held") return false;
      if (patch.handoff_at) handoffs++;
      Object.assign(report, patch);
      return true;
    },
    closeRequest: async () => { requestClosed = true; return true; },
    files: async () => files,
    signedLinks: async (paths, seconds) => { signedFor = seconds; return new Map(paths.map((p) => [p, `https://link.invalid/${p}`])); },
    deleteFiles: async () => { if (flags.deleteFails) return false; files = []; return true; },
    addSystemMessage: async (_id, t) => { if (flags.threadFails) return false; thread.unshift(t); return true; },
    systemMessages: async () => thread,
    member: async () => ({ email: "alice@example.invalid", name: "Alice" }),
  };
  const deps: Deps = {
    store, now: () => NOW,
    mail: async (to, subject, text) => { if (flags.mailFails) return false; mails.push({ to, subject, text }); return true; },
  };
  return {
    deps, report, calls, mails, thread, flags, files: () => files,
    closed: () => requestClosed, signedFor: () => signedFor, handoffs: () => handoffs,
    run: (body: Record<string, unknown>, caller = ADMIN) => runReview(deps, caller, { request_id: 41, ...body }),
  };
}

test("every action needs an admin with a second factor, before anything is read", async () => {
  for (const action of ACTIONS) {
    for (const [caller, status] of [[{ signedIn: false, adminAal2: false }, 401], [{ signedIn: true, adminAal2: false }, 403]] as const) {
      const f = fake();
      const r = await f.run({ action, reasons: ["dark"], outcome: "fixed", version: "4.13.0" }, caller);
      assert.equal(r.status, status, action);
      assert.deepEqual(f.calls, [], action);
      assert.equal(f.mails.length, 0);
    }
  }
});

test("page links last five minutes and never include the bundle", async () => {
  const f = fake();
  const r = await f.run({ action: "links" });
  assert.equal(LINK_SECONDS, 300);
  assert.equal(f.signedFor(), 300);
  assert.deepEqual(r.body.pages, [{ page_no: 3, page: "https://link.invalid/script/41/a.jpg", preview: "https://link.invalid/script/41/b.jpg" }]);
});

test("approve twice, at once or later, makes one hand-off", async () => {
  const f = fake();
  const [a, b] = await Promise.all([f.run({ action: "approve" }), f.run({ action: "approve" })]);
  const c = await f.run({ action: "approve" });
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 200]);
  assert.equal(f.handoffs(), 1);
  assert.equal(f.report.state, "received");
  assert.equal(f.mails.length, 0);
});

test("approve refuses an unfinished or withdrawn report", async () => {
  for (const state of ["uploading", "withdrawn", "scan_redo"]) {
    const f = fake({ state });
    assert.equal((await f.run({ action: "approve" })).status, 409, state);
    assert.equal(f.handoffs(), 0);
  }
});

test("reject deletes the files, closes, writes the thread and sends one email with no title in the subject", async () => {
  const f = fake();
  const r = await f.run({ action: "reject", reasons: ["dark"], message: "Edited paragraph." });
  assert.equal(r.status, 200);
  assert.equal(f.report.state, "scan_redo");
  assert.deepEqual(f.report.reject_reasons, ["dark"]);
  assert.equal(f.files().length, 0);
  assert.equal(f.closed(), true);
  assert.equal(f.report.email_outcome, "sent");
  assert.equal(f.mails.length, 1);
  assert.equal(f.mails[0].subject, "Your script report, number 41: the scan needs redoing");
  assert.ok(f.mails[0].text.includes("Edited paragraph."));
  assert.ok(f.mails[0].text.includes("We have deleted the pages you sent."));
  assert.equal(f.thread[0], f.mails[0].text);
  // A second press does nothing.
  assert.equal((await f.run({ action: "reject", reasons: ["dark"] })).status, 409);
  assert.equal(f.mails.length, 1);
});

test("cannot-support reasons use that email, and personal details locks its own wording", async () => {
  const f = fake();
  await f.run({ action: "reject", reasons: ["handwritten", "dark"] });
  assert.equal(f.report.state, "cannot_support");
  assert.ok(f.mails[0].text.includes("app reads printed text only"));
  assert.ok(!f.mails[0].text.includes("very dark"));

  const p = fake();
  await p.run({ action: "reject", reasons: ["personal_details", "handwritten"], message: "My own words" });
  assert.deepEqual(p.report.reject_reasons, ["personal_details"]);
  assert.ok(p.mails[0].text.includes("shows someone's personal details"));
  assert.ok(!p.mails[0].text.includes("My own words"));
  assert.equal(p.files().length, 0);
});

test("reject needs a known reason and a message, and is refused after hand-off", async () => {
  const f = fake();
  assert.equal((await f.run({ action: "reject", reasons: [] })).status, 400);
  assert.equal((await f.run({ action: "reject", reasons: ["rude"] })).status, 400);
  assert.equal((await f.run({ action: "reject", reasons: ["other"] })).status, 400);
  assert.equal((await f.run({ action: "reject", reasons: ["dark"], message: "  " })).status, 400);
  assert.equal(f.report.state, "received");
  const h = fake({ handoff_at: "2027-01-09T00:00:00Z" });
  assert.equal((await h.run({ action: "reject", reasons: ["dark"] })).status, 409);
  assert.equal(h.files().length, 3);
});

test("a failed file deletion is reported and can be retried", async () => {
  const f = fake({}, { deleteFails: true });
  const r = await f.run({ action: "reject", reasons: ["blur"] });
  assert.equal(r.body.files_deleted, false);
  assert.equal(r.body.email, "held");
  assert.equal(f.mails.length, 0);
  assert.equal(f.files().length, 3);
  assert.equal((await f.run({ action: "delete-files" })).status, 502);
  f.flags.deleteFails = false;
  assert.equal((await f.run({ action: "delete-files" })).status, 200);
  assert.equal(f.files().length, 0);
});

test("delete-files refuses pages that are still needed", async () => {
  for (const over of [{ state: "received" }, { state: "uploading" }, { state: "received", handoff_at: "2027-01-09T00:00:00Z" }]) {
    const f = fake(over);
    assert.equal((await f.run({ action: "delete-files" })).status, 409);
    assert.equal(f.files().length, 3);
  }
});

test("a failed email is recorded, the thread message stands, and resend sends the same text", async () => {
  const f = fake({}, { mailFails: true });
  const r = await f.run({ action: "reject", reasons: ["skew"], message: "Edited paragraph." });
  assert.equal(r.body.email, "failed");
  assert.equal(f.report.email_outcome, "failed");
  assert.equal(f.thread.length, 1);
  f.flags.mailFails = false;
  f.thread.unshift("Another system note");
  const again = await f.run({ action: "resend" });
  assert.equal(again.body.email, "sent");
  assert.equal(f.report.email_outcome, "sent");
  assert.ok(f.mails[0].text.includes("Edited paragraph."));
  assert.equal(f.mails[0].subject, "Your script report, number 41: the scan needs redoing");
  assert.equal((await f.run({ action: "resend" })).status, 409);
});

test("resend rebuilds the message when the thread copy was not saved", async () => {
  const f = fake({}, { mailFails: true, threadFails: true });
  await f.run({ action: "reject", reasons: ["blur"] });
  f.flags.mailFails = false;
  f.flags.threadFails = false;
  assert.equal((await f.run({ action: "resend" })).status, 200);
  assert.ok(f.mails[0].text.includes("letters in the scan are blurred"));
});

test("fixed is held until 'version is live', then sent once", async () => {
  const early = fake({ handoff_at: "2027-01-09T00:00:00Z" });
  assert.equal((await early.run({ action: "outcome", outcome: "fixed", version: "4.13.0" })).status, 409);

  const f = fake({ state: "looking", handoff_at: "2027-01-09T00:00:00Z", nas_received_at: "2027-01-09T01:00:00Z" });
  assert.equal((await f.run({ action: "outcome", outcome: "fixed", version: "soon" })).status, 400);
  const held = await f.run({ action: "outcome", outcome: "fixed", version: "4.13.0" });
  assert.equal(held.body.held, true);
  assert.equal(f.report.state, "looking");
  assert.equal(f.report.pending_outcome, "fixed");
  assert.equal(f.report.email_outcome, "held");
  assert.equal(f.mails.length, 0);
  assert.equal(f.thread.length, 0);
  assert.equal(f.closed(), false);

  assert.equal((await f.run({ action: "send-fixed", version: "4.12.0" })).status, 409);
  assert.equal((await f.run({ action: "send-fixed", version: "4.13.0" })).status, 200);
  assert.equal(f.report.state, "fixed");
  assert.equal(f.report.pending_outcome, null);
  assert.equal(f.mails[0].subject, "Your script report, number 41: fixed in version 4.13.0");
  assert.ok(f.mails[0].text.includes(`We will delete the pages you sent by ${longDate(deleteByAfterClose("2027-01-08T12:00:00Z", NOW))}.`));
  assert.equal((await f.run({ action: "send-fixed", version: "4.13.0" })).status, 409);
  assert.equal(f.mails.length, 1);
});

test("an outcome after hand-off must match its reasons; withdrawn reports take no outcome", async () => {
  const onNas = { state: "looking", handoff_at: "2027-01-09T00:00:00Z", nas_received_at: "2027-01-09T01:00:00Z" };
  const f = fake(onNas);
  assert.equal((await f.run({ action: "outcome", outcome: "cannot_support", reasons: ["dark"] })).status, 400);
  assert.equal((await f.run({ action: "outcome", outcome: "cannot_support", reasons: ["screenplay"] })).status, 200);
  assert.ok(f.mails[0].text.includes("laid out as a screenplay"));
  const w = fake({ ...onNas, state: "withdrawn" });
  assert.equal((await w.run({ action: "outcome", outcome: "fixed", version: "4.13.0" })).status, 409);
  assert.equal((await w.run({ action: "outcome", outcome: "scan_redo", reasons: ["dark"] })).status, 409);
});

test("unknown action, missing number and unknown report", async () => {
  const f = fake();
  assert.equal((await f.run({ action: "publish" })).status, 400);
  assert.equal((await runReview(f.deps, ADMIN, { action: "approve" })).status, 400);
  assert.equal((await f.run({ action: "approve", request_id: 99 })).status, 404);
});

test("no subject line carries the title, and every reason but 'other' has wording", async () => {
  for (const reason of REASONS) {
    const f = fake();

    await f.run({ action: "reject", reasons: [reason.code], message: reason.paragraph || "Typed by the admin." });
    assert.ok(!f.mails[0].subject.includes(TITLE), reason.code);
    assert.equal(outcomeFor([reason.code]), reason.outcome);
    assert.equal(defaultMessage([reason.code]) !== "", reason.code !== "other");
  }
});

const ON_NAS = { state: "looking", handoff_at: "2027-01-09T00:00:00Z", nas_received_at: "2027-01-09T01:00:00Z" };

test("personal details before hand-off: website delete, then its own email with no delete-by line", async () => {
  const f = fake();
  await f.run({ action: "reject", reasons: ["personal_details"] });
  assert.equal(f.files().length, 0);
  assert.equal(f.report.purge_requested_at, null);
  assert.equal(f.mails[0].subject, "Your script report, number 41: please send it again");
  assert.ok(f.mails[0].text.includes("Import the script again first"));
  for (const no of ["We will delete the pages", "System snapshots", "because of the scan"]) {
    assert.ok(!f.mails[0].text.includes(no), no);
  }
});

test("personal details after the NAS has the pages: deletion is asked for and nothing is sent from here", async () => {
  const f = fake(ON_NAS);
  const asked = await f.run({ action: "outcome", outcome: "scan_redo", reasons: ["personal_details"] });
  assert.equal(asked.body.purge, true);
  // What the NAS route (P8.5) looks for before it sends email 2.2a. purged_at is its to set, never ours.
  assert.equal(f.report.purge_requested_at, "2027-01-10T12:00:00.000Z");
  assert.equal(f.report.purged_at, null);
  assert.equal(f.report.state, "scan_redo");
  assert.equal(f.report.email_outcome, "held");
  assert.deepEqual(f.report.reject_reasons, ["personal_details"]);
  assert.equal(f.closed(), true);
  // Nothing more can be sent from here while it waits, including by the deletion button.
  assert.equal((await f.run({ action: "outcome", outcome: "scan_redo", reasons: ["personal_details"] })).status, 409);
  assert.equal((await f.run({ action: "outcome", outcome: "fixed", version: "4.13.0" })).status, 409);
  assert.equal((await f.run({ action: "resend" })).status, 409);
  assert.equal((await f.run({ action: "delete-files" })).status, 200);
  assert.equal(f.mails.length + f.thread.length, 0);
  assert.equal(f.report.email_outcome, "held");
});

test("a failed 2.2a send from the NAS route can be resent here, but not without purged_at", async () => {
  const failed = { ...ON_NAS, state: "scan_redo", reject_reasons: ["personal_details"], email_outcome: "failed",
    purge_requested_at: "2027-01-10T11:00:00Z" };
  const early = fake(failed);
  assert.equal((await early.run({ action: "resend" })).status, 409);
  assert.equal(early.mails.length, 0);
  const f = fake({ ...failed, purged_at: "2027-01-10T11:30:00Z" });
  assert.equal((await f.run({ action: "resend" })).status, 200);
  assert.equal(f.mails[0].subject, "Your script report, number 41: please send it again");
  assert.ok(f.mails[0].text.includes("System snapshots may hold a copy for up to 7 days more."));
});

test("an email that says the pages are deleted waits for the deletion, then goes once", async () => {
  for (const reasons of [["personal_details"], ["files_damaged"], ["dark"], ["handwritten"]]) {
    const f = fake({}, { deleteFails: true });
    const r = await f.run({ action: "reject", reasons, message: "Edited paragraph." });
    assert.equal(r.body.email, "held", reasons[0]);
    assert.equal(f.report.email_outcome, "held");
    assert.equal(f.mails.length + f.thread.length, 0);
    assert.equal((await f.run({ action: "resend" })).status, 409);
    // Retry while it still fails: nothing changes.
    assert.equal((await f.run({ action: "delete-files" })).status, 502);
    assert.equal(f.mails.length, 0);
    f.flags.deleteFails = false;
    const [a, b] = await Promise.all([f.run({ action: "delete-files" }), f.run({ action: "delete-files" })]);
    await f.run({ action: "delete-files" });
    assert.deepEqual([a.status, b.status], [200, 200]);
    assert.equal(f.mails.length, 1, reasons[0]);
    assert.equal(f.thread.length, 1);
    assert.equal(f.report.email_outcome, "sent");
    assert.equal(f.report.held_email, null);
    if (reasons[0] === "dark") assert.ok(f.mails[0].text.includes("Edited paragraph."));
  }
});

test("damaged files cannot be chosen once the server has the pages", async () => {
  const f = fake(ON_NAS);
  assert.equal((await f.run({ action: "outcome", outcome: "scan_redo", reasons: ["files_damaged"] })).status, 400);
  assert.equal(f.mails.length, 0);
});

test("files damaged has its own email, alone, and resend finds it by its own marker", async () => {
  const f = fake({}, { mailFails: true });
  await f.run({ action: "reject", reasons: ["dark", "files_damaged"], message: "My own words" });
  assert.deepEqual(f.report.reject_reasons, ["files_damaged"]);
  assert.equal(f.report.state, "scan_redo");
  assert.ok(f.thread[0].includes("This is not your fault"));
  assert.ok(f.thread[0].includes("We have deleted the pages you sent."));
  assert.ok(!f.thread[0].includes("My own words"));
  f.flags.mailFails = false;
  f.thread.unshift("Hello Alice, The app cannot read them well because of the scan itself.");
  assert.equal((await f.run({ action: "resend" })).status, 200);
  assert.ok(f.mails[0].text.includes("This is not your fault"));
});

test("each email marker is found only in its own email", () => {
  const input = { name: "Alice", id: 41, title: TITLE, message: "Words.", version: "4.13.0", onOurServer: true, deleteByMs: NOW };
  const kinds = ["scan_redo", "cannot_support", "fixed", "personal_details", "files_damaged"] as const;
  for (const kind of kinds) {
    const { text } = outcomeEmail(kind, input);
    assert.deepEqual(kinds.filter((k) => text.includes(OUTCOME_MARKER[k])), [kind]);
  }
});

test("held outcomes are readable by the admin only", async () => {
  const f = fake({ ...ON_NAS, pending_outcome: "fixed", fixed_in_version: "4.13.0" });
  const r = await runReview(f.deps, ADMIN, { action: "held" });
  assert.deepEqual(r.body.held, [{ request_id: 41, pending_outcome: "fixed", fixed_in_version: "4.13.0", nas_refusal: null }]);
});

// ---- An interrupted request must not lose the email (the function can be killed at any await).

const EDITED = "Edited: only page 3 is too dark.";
const PENDING_FIXED = { ...ON_NAS, pending_outcome: "fixed", fixed_in_version: "4.13.0", email_outcome: "held" };
const SENDS: [string, Partial<ReviewReport>, Record<string, unknown>][] = [
  ["reject", {}, { action: "reject", reasons: ["dark"], message: EDITED }],
  ["outcome", ON_NAS, { action: "outcome", outcome: "scan_redo", reasons: ["dark"], message: EDITED }],
  ["send-fixed", PENDING_FIXED, { action: "send-fixed", version: "4.13.0" }],
  ["held fixed, then scan redo", PENDING_FIXED, { action: "outcome", outcome: "scan_redo", reasons: ["dark"], message: EDITED }],
];

test("a request killed during deletion or sending leaves an email that can still be sent, truthfully", async () => {
  for (const [name, over, body] of SENDS) {
    for (const hangAt of ["deleteFiles", "mail"] as const) {
      const f = fake(over);
      const real = { deleteFiles: f.deps.store.deleteFiles, mail: f.deps.mail };
      if (hangAt === "mail") f.deps.mail = () => new Promise<boolean>(() => {});
      else f.deps.store.deleteFiles = () => new Promise<boolean>(() => {});
      void f.run(body);
      await new Promise((r) => setTimeout(r, 20));
      f.deps.mail = real.mail;
      f.deps.store.deleteFiles = real.deleteFiles;
      const label = `${name} killed at ${hangAt}`;
      assert.ok(["held", "failed"].includes(f.report.email_outcome), `${label}: ${f.report.email_outcome}`);
      await f.run({ action: f.report.email_outcome === "failed" ? "resend" : "delete-files" });
      assert.equal(f.mails.length, 1, label);
      assert.equal(f.report.email_outcome, "sent", label);
      if (body.message) assert.ok(f.mails[0].text.includes(EDITED), label);
      if (over.nas_received_at) assert.doesNotMatch(f.mails[0].text, /We have deleted/, label);
    }
  }
});

test("resend sends the edited text even when the thread copy was never saved, including 'Other'", async () => {
  const f = fake(ON_NAS, { mailFails: true, threadFails: true });
  await f.run({ action: "outcome", outcome: "scan_redo", reasons: ["other"], message: EDITED });
  f.flags.mailFails = false;
  f.flags.threadFails = false;
  assert.equal((await f.run({ action: "resend" })).body.email, "sent");
  assert.ok(f.mails[0].text.includes(EDITED));
  assert.equal(f.thread.length, 1);
  assert.equal(f.report.held_email, null);
});

test("a mail request that never answers is given up on", async () => {
  const hanging = ((_: string, init: RequestInit) => new Promise((_ok, fail) => {
    init.signal?.addEventListener("abort", () => fail(new Error("aborted")));
  })) as unknown as typeof fetch;
  const send = brevoMail(hanging, "key", "Actors Lines <hello@example.invalid>", 20);
  const result = await Promise.race([
    send("a@example.invalid", "s", "t"), new Promise((r) => setTimeout(() => r("still waiting"), 200))]);
  assert.equal(result, false);
});
