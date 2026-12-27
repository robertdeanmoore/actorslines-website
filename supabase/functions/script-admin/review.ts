// Robert's actions on a script report (WIP #255 P8.3). Every action needs an admin session with a second
// factor, checked before anything is read. Each state change is a conditional update, so a double press or a
// withdrawal at the same moment cannot act twice. Logs carry request numbers and fixed words only.

import {
  aloneReason, defaultMessage, deleteByAfterClose, emailKind, type EmailKind, isReasonCode, MAX_MESSAGE, normaliseReasons, OUTCOME_MARKER,
  outcomeEmail, outcomeFor, outcomeSubject, VERSION_RE, type OutcomeState, type ReasonCode,
} from "./review_rules.ts";

export const LINK_SECONDS = 300;
export const ACTIONS = ["links", "reject", "approve", "outcome", "send-fixed", "resend", "delete-files", "held"];
const OPEN = ["received", "looking"];

export type ReviewReport = {
  request_id: number; author_id: string; state: string; title: string; received_at: string;
  handoff_at: string | null; nas_received_at: string | null; pending_outcome: string | null;
  fixed_in_version: string | null; email_outcome: string; reject_reasons: string[];
  /** Set here when pages already on the NAS must go. The NAS route (P8.5) then deletes, sets purged_at (only
   *  its signed confirm ever does) and sends email 2.2a itself. */
  purge_requested_at: string | null; purged_at: string | null;
  /** The outcome email as worded, kept from the state change until it has been sent. Not readable by clients. */
  held_email: string | null;
};
/** What the admin screens cannot read directly: an unsent outcome, and why the NAS turned a report back. */
export type Held = {
  request_id: number; pending_outcome: string | null; fixed_in_version: string | null; nas_refusal: string | null;
};
export type ReviewFile = { page_no: number | null; role: string; storage_path: string };
/** Conditions that must still hold when the change is written. */
export type Guard = {
  states: string[]; handoff?: "none" | "set"; nas?: "set"; pending?: "fixed";
  /** "none": no server deletion asked for. */
  purge?: "none";
  /** Only while the email is still held: claims it, so it is sent once. */
  email?: "held";
};
export type Patch = Partial<Pick<ReviewReport,
  "state" | "handoff_at" | "pending_outcome" | "fixed_in_version" | "email_outcome" | "reject_reasons" | "purge_requested_at" | "held_email">>
  & { closed_at?: string };

export interface ReviewStore {
  find(requestId: number): Promise<ReviewReport | null>;
  /** Reports with an unsent outcome or a NAS refusal. Clients cannot read these columns. */
  held(): Promise<Held[]>;
  /** true only when this call made the change. */
  change(requestId: number, guard: Guard, patch: Patch): Promise<boolean>;
  closeRequest(requestId: number): Promise<boolean>;
  files(requestId: number): Promise<ReviewFile[]>;
  signedLinks(paths: string[], seconds: number): Promise<Map<string, string>>;
  /** Removes the objects, then their rows. On failure the rows stay, so it can be tried again. */
  deleteFiles(requestId: number): Promise<boolean>;
  addSystemMessage(requestId: number, text: string): Promise<boolean>;
  /** System messages of the request, newest first. */
  systemMessages(requestId: number): Promise<string[]>;
  member(userId: string): Promise<{ email: string | null; name: string }>;
}

export type Mail = (to: string, subject: string, text: string) => Promise<boolean>;
export type Caller = { signedIn: boolean; adminAal2: boolean };
export type Deps = { store: ReviewStore; mail: Mail; now: () => number };
export type Reply = { status: number; body: Record<string, unknown> };

const err = (status: number, message: string): Reply => ({ status, body: { error: message } });
const ok = (body: Record<string, unknown>): Reply => ({ status: 200, body: { ok: true, ...body } });
const CHANGED = "This report has changed. Reload the page.";

/** Does this outcome's email tell the member the pages are already deleted? */
const saysDeleted = (kind: EmailKind, onOurServer: boolean) =>
  !onOurServer || kind === "personal_details" || kind === "files_damaged";

async function deliver(deps: Deps, report: ReviewReport, subject: string, text: string): Promise<"sent" | "failed"> {
  let sent = false;
  try {
    const { email } = await deps.store.member(report.author_id);
    if (email) sent = await deps.mail(email, subject, text);
  } catch {
    sent = false;
  }
  const status = sent ? "sent" : "failed";
  await deps.store.change(report.request_id, { states: [report.state] },
    sent ? { email_outcome: status, held_email: null } : { email_outcome: status }).catch(() => false);
  return status;
}

type Detail = { message?: string; version?: string; reasons?: readonly string[] };
type Composed = { kind: EmailKind; subject: string; text: string };

/** The email for a final outcome. It is written with the state change, so a killed request cannot lose it. */
async function compose(deps: Deps, report: ReviewReport, state: OutcomeState, detail: Detail): Promise<Composed> {
  const { name } = await deps.store.member(report.author_id).catch(() => ({ name: "there" }));
  const kind = emailKind(state, detail.reasons ?? []);
  return {
    kind,
    ...outcomeEmail(kind, {
      name, id: report.request_id, title: report.title, message: detail.message, version: detail.version,
      onOurServer: report.nas_received_at !== null,
      deleteByMs: deleteByAfterClose(report.received_at, deps.now()),
    }),
  };
}

/** Final outcome, already written to the report with its email: close the request, delete website files, tell
 *  the member. "written" is what that change set: "held" until the website copy is gone, else "failed". */
async function finish(
  deps: Deps, report: ReviewReport, state: OutcomeState, mail: Composed, written: "held" | "failed",
): Promise<Reply> {
  const id = report.request_id;
  const closed = await deps.store.closeRequest(id).catch(() => false);
  const filesDeleted = await deps.store.deleteFiles(id).catch(() => false);
  const waits = ok({ request_id: id, state, files_deleted: filesDeleted, email: "held", request_closed: closed });
  if (written === "held") {
    // Neither emailed nor posted while the email would be untrue: "delete-files" sends it after the deletion.
    if (!filesDeleted && saysDeleted(mail.kind, report.nas_received_at !== null)) return waits;
    if (!(await deps.store.change(id, { states: [state], email: "held" }, { email_outcome: "failed" }))) return waits;
  }
  const thread = await deps.store.addSystemMessage(id, mail.text).catch(() => false);
  const email = await deliver(deps, { ...report, state }, mail.subject, mail.text);
  console.log(`[script-admin] outcome request_id=${id} state=${state} files_deleted=${filesDeleted} email=${email}`);
  return ok({ request_id: id, state, files_deleted: filesDeleted, email, thread, request_closed: closed });
}

/** Sends an email that was waiting for the website deletion, which has now worked. Once only. */
async function sendHeld(deps: Deps, report: ReviewReport): Promise<"sent" | "failed" | null> {
  const state = report.state;
  // A held "fixed" report is still open; a purge is sent by the NAS route; a withdrawn one says nothing.
  if (report.email_outcome !== "held" || report.purge_requested_at || (state !== "scan_redo" && state !== "cannot_support")) {
    return null;
  }
  const kind = emailKind(state, report.reject_reasons);
  const { name } = await deps.store.member(report.author_id).catch(() => ({ name: "there" }));
  const text = report.held_email ?? outcomeEmail(kind, {
    name, id: report.request_id, title: report.title, message: defaultMessage(report.reject_reasons as ReasonCode[]),
    onOurServer: report.nas_received_at !== null, deleteByMs: deleteByAfterClose(report.received_at, deps.now()),
  }).text;
  // Claimed as "failed": a second press cannot send again, and a crash leaves it where Resend finds it.
  if (!(await deps.store.change(report.request_id, { states: [state], email: "held" },
    { email_outcome: "failed" }))) return null;
  await deps.store.addSystemMessage(report.request_id, text).catch(() => false);
  return deliver(deps, report, outcomeSubject(kind, report.request_id), text);
}

/** Reasons and message for a "scan needs redoing" or "cannot support" outcome. */
function readReasons(body: Record<string, unknown>): { codes: ReasonCode[]; message: string } | string {
  const raw = body.reasons;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 12 || !raw.every(isReasonCode)) return "Pick at least one reason";
  const codes = normaliseReasons(raw as ReasonCode[]);
  // A reason with its own email always uses its own wording.
  const message = aloneReason(codes) || typeof body.message !== "string"
    ? defaultMessage(codes) : body.message.trim();
  if (!message) return "Write the message to the member";
  if (message.length > MAX_MESSAGE) return `The message must be at most ${MAX_MESSAGE} characters`;
  return { codes, message };
}

export async function runReview(deps: Deps, caller: Caller, body: unknown): Promise<Reply> {
  if (!caller.signedIn) return err(401, "Not signed in");
  if (!caller.adminAal2) return err(403, "Admin sign-in with your second factor is needed");
  if (!body || typeof body !== "object") return err(400, "Invalid request body");
  const b = body as Record<string, unknown>;
  const action = b.action as string;
  if (!ACTIONS.includes(action)) return err(400, "Unknown action");
  if (action === "held") return ok({ held: await deps.store.held() });
  const id = b.request_id as number;
  if (!Number.isInteger(id) || id <= 0) return err(400, "request_id required");
  const report = await deps.store.find(id);
  if (!report) return err(404, "Report not found");
  const nowIso = new Date(deps.now()).toISOString();

  if (action === "links") {
    const files = (await deps.store.files(id)).filter((f) => f.page_no !== null);
    const urls = await deps.store.signedLinks(files.map((f) => f.storage_path), LINK_SECONDS);
    const pages = new Map<number, { page_no: number; page: string | null; preview: string | null }>();
    for (const f of files) {
      const entry = pages.get(f.page_no!) ?? { page_no: f.page_no!, page: null, preview: null };
      if (f.role === "page" || f.role === "preview") entry[f.role] = urls.get(f.storage_path) ?? null;
      pages.set(f.page_no!, entry);
    }
    return ok({ expires_in: LINK_SECONDS, pages: [...pages.values()].sort((a, z) => a.page_no - z.page_no) });
  }

  if (action === "approve") {
    if (report.handoff_at && OPEN.includes(report.state)) return ok({ request_id: id, already: true });
    // The state stays "received" until the NAS confirms (P8.5 sets "looking" and nas_received_at).
    if (await deps.store.change(id, { states: ["received"], handoff: "none" }, { handoff_at: nowIso })) {
      console.log(`[script-admin] handoff request_id=${id}`);
      return ok({ request_id: id, already: false });
    }
    const now = await deps.store.find(id);
    return now?.handoff_at && OPEN.includes(now.state) ? ok({ request_id: id, already: true }) : err(409, CHANGED);
  }

  if (action === "reject") {
    const read = readReasons(b);
    if (typeof read === "string") return err(400, read);
    const state = outcomeFor(read.codes);
    const mail = await compose(deps, report, state, { message: read.message, reasons: read.codes });
    const done = await deps.store.change(id, { states: ["uploading", "received"], handoff: "none" }, {
      state, closed_at: nowIso, reject_reasons: read.codes, pending_outcome: null,
      email_outcome: "held", held_email: mail.text,
    });
    if (!done) return err(409, CHANGED);
    return finish(deps, report, state, mail, "held");
  }

  if (action === "outcome") {
    if (!report.nas_received_at) return err(409, "The pages are not on your server yet");
    const guard: Guard = { states: OPEN, nas: "set", purge: "none" };
    if (b.outcome === "fixed") {
      const version = typeof b.version === "string" ? b.version.trim() : "";
      if (!VERSION_RE.test(version)) return err(400, "Give the version number, for example 4.13.0");
      const held = await deps.store.change(id, guard,
        { pending_outcome: "fixed", fixed_in_version: version, email_outcome: "held" });
      return held ? ok({ request_id: id, state: report.state, held: true }) : err(409, CHANGED);
    }
    const read = readReasons(b);
    if (typeof read === "string") return err(400, read);
    const state = outcomeFor(read.codes);
    if (b.outcome !== state) return err(400, "The reasons do not match the outcome");
    // Damaged files are turned back before the server takes them; after that they were checked and read.
    if (read.codes.includes("files_damaged")) return err(400, "These files have already arrived on your server");
    if (read.codes.includes("personal_details")) {
      // The email says the pages are deleted, so nothing is sent here: the NAS route deletes, then sends it.
      const asked = await deps.store.change(id, guard, {
        state, closed_at: nowIso, reject_reasons: read.codes, pending_outcome: null,
        purge_requested_at: nowIso, email_outcome: "held", held_email: null,
      });
      if (!asked) return err(409, CHANGED);
      await deps.store.closeRequest(id).catch(() => false);
      await deps.store.deleteFiles(id).catch(() => false);
      console.log(`[script-admin] purge requested request_id=${id}`);
      return ok({ request_id: id, state, purge: true });
    }
    const mail = await compose(deps, report, state, { message: read.message, reasons: read.codes });
    const done = await deps.store.change(id, guard, {
      state, closed_at: nowIso, reject_reasons: read.codes, pending_outcome: null,
      email_outcome: "failed", held_email: mail.text,
    });
    if (!done) return err(409, CHANGED);
    return finish(deps, report, state, mail, "failed");
  }

  if (action === "send-fixed") {
    const version = report.fixed_in_version;
    if (report.pending_outcome !== "fixed" || !version) return err(409, CHANGED);
    // The version the admin saw must still be the one held.
    if (b.version !== version) return err(409, CHANGED);
    const mail = await compose(deps, report, "fixed", { version });
    const done = await deps.store.change(id, { states: OPEN, pending: "fixed", purge: "none" },
      { state: "fixed", closed_at: nowIso, pending_outcome: null, email_outcome: "failed", held_email: mail.text });
    if (!done) return err(409, CHANGED);
    return finish(deps, report, "fixed", mail, "failed");
  }

  if (action === "resend") {
    if (report.purge_requested_at && !report.purged_at) return err(409, "Your server has not confirmed the deletion yet");
    const state = report.state === "closed_no_fix" ? report.state
      : emailKind(report.state as OutcomeState, report.reject_reasons);
    const marker = OUTCOME_MARKER[state];
    if (!marker || report.email_outcome !== "failed") return err(409, "There is no failed email to send again");
    const thread = await deps.store.systemMessages(id);
    // The stored wording first (it has Robert's edits), then the thread copy.
    const kept = state === "closed_no_fix" ? null : report.held_email;
    let text = kept ?? thread.find((m) => m.includes(marker));
    if (!text) {
      // Neither was saved: rebuild from what is stored, with the standard paragraphs.
      if (state === "closed_no_fix") return err(409, "The message was not saved, so it cannot be sent again");
      const message = defaultMessage(report.reject_reasons as ReasonCode[]);
      if (!message && (state === "scan_redo" || state === "cannot_support")) {
        return err(409, "The message was not saved, so it cannot be sent again");
      }
      const { name } = await deps.store.member(report.author_id);
      text = outcomeEmail(state, {
        name, id, title: report.title, message, version: report.fixed_in_version ?? "",
        onOurServer: report.nas_received_at !== null, deleteByMs: deleteByAfterClose(report.received_at, deps.now()),
      }).text;
    }
    if (!thread.includes(text)) await deps.store.addSystemMessage(id, text).catch(() => false);
    const email = await deliver(deps, report, outcomeSubject(state, id, report.fixed_in_version ?? ""), text);
    return ok({ request_id: id, email });
  }

  // delete-files: the retry button. Never for a report whose pages are still wanted.
  if (OPEN.includes(report.state) && !report.nas_received_at) return err(409, "These pages are still needed");
  if (report.state === "uploading") return err(409, "These pages are still needed");
  if (!(await deps.store.deleteFiles(id))) return err(502, "Could not delete the page files. Try again.");
  const email = await sendHeld(deps, report);
  return ok({ request_id: id, files_deleted: true, ...(email ? { email } : {}) });
}
