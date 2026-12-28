// The `script` branch of submit-request-app (WIP #255 P8.2): submit, confirm, upload-urls, withdraw, list.
// All database and storage work goes through `ScriptStore` (script_store.ts), so these rules are tested
// with a fake. Logs carry request numbers and fixed words only, never page content.

import {
  adminNoticeEmail, flagCount, inspectJpeg, MAX_PIXELS,
  receivedEmail, REPORT_MAX_BYTES, scriptStoragePath, SCRIPT_PER_DAY, validateBundle, validateScriptSubmit,
  USER_CAP_BYTES, WAITING_CAP_BYTES, withdrawnEmail, worstPage, type FileRole, type ScriptReport,
} from "./script_policy.ts";

export type StoredReport = {
  request_id: number; author_id: string; state: string; title: string; page_count: number; email_received: string;
};
export type StoredFile = {
  id: number; role: FileRole; page_no: number | null; mime: string; declared_size: number; storage_path: string; status: string;
};

/** What the app is told about one of the member's own reports. Never a held outcome. */
export type OwnReport = {
  request_id: number; client_report_id: string; title: string; received_at: string; state: string;
  released_version: string | null;
};

export interface ScriptStore {
  /** This member's reports only, newest first. */
  listOwn(userId: string): Promise<OwnReport[]>;
  intakeOpen(): Promise<boolean>;
  /** Real bytes waiting on the website: everyone's, and this member's (script_load, migration 0056). */
  waitingLoad(userId: string): Promise<{ totalBytes: number; userBytes: number }>;
  rateLimit(bucket: string, max: number, window: string): Promise<boolean>;
  findByClientId(userId: string, clientReportId: string): Promise<StoredReport | null>;
  findReport(requestId: number): Promise<StoredReport | null>;
  /** All four inserts or nothing. "duplicate" = same user and client_report_id already stored;
   *  "limit" = too many of this member's reports are already waiting. */
  create(userId: string, report: ScriptReport, summary: { flagCount: number; worstPage: number },
    pathFor: (requestId: number, role: FileRole) => string): Promise<number | "duplicate" | "limit" | null>;
  files(requestId: number): Promise<StoredFile[]>;
  pageNumbers(requestId: number): Promise<number[]>;
  signedUpload(path: string, upsert: boolean): Promise<{ signedUrl: string; token: string } | null>;
  /** Stored size of each uploaded object of this report, by path, without reading it. */
  objectSizes(requestId: number): Promise<Map<string, number>>;
  /** null = not uploaded. Reads at most `max` + 1 bytes. */
  download(path: string, max: number): Promise<Uint8Array | null>;
  removeObject(path: string): Promise<boolean>;
  /** `sha256` is of the bytes just checked; the NAS compares it (P8.5). */
  markConfirmed(fileId: number, sha256: string): Promise<void>;
  /** uploading -> received, once. true only for the call that made the change. */
  markReceived(requestId: number): Promise<boolean>;
  setReceivedEmail(requestId: number, status: "sent" | "failed"): Promise<void>;
  /** The same text as the email, in the request's message thread (wording file section 2). */
  addSystemMessage(requestId: number, text: string): Promise<boolean>;
  /** Author's withdraw: state, cancelled hand-off, request closed, description replaced, page rows gone. */
  withdraw(requestId: number): Promise<boolean>;
  /** Deletes the file rows (which queues their paths), removes the objects now, clears the queue on success. */
  deleteFiles(requestId: number): Promise<boolean>;
}

/** "applicant" (a member) gets the branded mail, "admin" text only: see messageFields in email_brand.ts. */
export type Mail = (to: string, subject: string, text: string, audience: "applicant" | "admin") => Promise<boolean>;
export type ScriptUser = { id: string; email?: string | null; name?: string | null };
export type Deps = { store: ScriptStore; mail: Mail; adminEmail: string | null; now: () => number; uuid: () => string };
export type Reply = { status: number; body: Record<string, unknown> };

const err = (status: number, message: string): Reply => ({ status, body: { error: message } });
const ok = (body: Record<string, unknown>): Reply => ({ status: 200, body: { ok: true, ...body } });
export const TOO_MANY_WAITING =
  "You already have script reports waiting. Please wait for an answer, or withdraw one, then try again.";
/** Confirms that read the files, per report per hour. */
export const CONFIRM_READS_PER_HOUR = 6;
export const LISTS_PER_HOUR = 60;

async function uploadsFor(deps: Deps, requestId: number, upsert: boolean) {
  const uploads: unknown[] = [];
  let failed = 0;
  for (const f of (await deps.store.files(requestId)).filter((x) => x.status === "pending")) {
    const signed = await deps.store.signedUpload(f.storage_path, upsert);
    if (!signed) { failed++; continue; }
    uploads.push({
      attachment_id: f.id, role: f.role, page_no: f.page_no, content_type: f.mime, max_bytes: f.declared_size,
      path: f.storage_path, signed_url: signed.signedUrl, token: signed.token,
    });
  }
  return { uploads, upload_problems: failed };
}

async function duplicateReply(deps: Deps, found: StoredReport): Promise<Reply> {
  const uploads = found.state === "uploading" ? await uploadsFor(deps, found.request_id, true) : { uploads: [], upload_problems: 0 };
  return ok({ request_id: found.request_id, duplicate: true, state: found.state, ...uploads });
}

export async function submitScript(deps: Deps, user: ScriptUser, body: unknown): Promise<Reply> {
  const v = validateScriptSubmit(body, deps.now());
  if (!v.ok) return err(400, v.error);
  const report = v.value;

  const earlier = await deps.store.findByClientId(user.id, report.clientReportId);
  if (earlier) return duplicateReply(deps, earlier);
  if (!(await deps.store.intakeOpen())) return err(503, "Script reports are not open yet. Please try again later.");
  const size = report.files.reduce((n, f) => n + f.size, 0);
  const load = await deps.store.waitingLoad(user.id);
  if (load.userBytes + size > USER_CAP_BYTES) return err(429, TOO_MANY_WAITING);
  if (load.totalBytes + size > WAITING_CAP_BYTES) {
    return err(503, "We cannot take new script reports just now. Please try again later.");
  }
  if (!(await deps.store.rateLimit(`app-script-d:${user.id}`, SCRIPT_PER_DAY, "1 day"))) {
    return err(429, "You have reached the limit of 3 script reports a day.");
  }
  const summary = { flagCount: report.pages.reduce((n, p) => n + flagCount(p.checks), 0), worstPage: worstPage(report.pages) };
  const created = await deps.store.create(user.id, report, summary,
    (id, role) => scriptStoragePath(id, deps.uuid(), role));
  if (created === "limit") return err(429, TOO_MANY_WAITING);
  if (created === "duplicate") {
    const found = await deps.store.findByClientId(user.id, report.clientReportId);
    return found ? duplicateReply(deps, found) : err(500, "Could not save your report");
  }
  if (created === null) return err(500, "Could not save your report");
  console.log(`[submit-request-app] ok action=submit kind=script request_id=${created} pages=${report.pages.length}`);
  return ok({ request_id: created, duplicate: false, state: "uploading", ...await uploadsFor(deps, created, false) });
}

/** The caller's own script report; anything else looks like "not found". */
async function own(deps: Deps, user: ScriptUser, requestId: number): Promise<StoredReport | null> {
  const r = await deps.store.findReport(requestId);
  return r && r.author_id === user.id ? r : null;
}

export async function uploadUrlsScript(deps: Deps, user: ScriptUser, requestId: number): Promise<Reply> {
  const report = await own(deps, user, requestId);
  if (!report) return err(404, "Request not found");
  if (report.state !== "uploading") return err(409, "This report is already complete");
  return ok({ request_id: requestId, ...await uploadsFor(deps, requestId, true) });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function confirmScript(deps: Deps, user: ScriptUser, requestId: number): Promise<Reply> {
  const report = await own(deps, user, requestId);
  if (!report) return err(404, "Request not found");
  const done = (complete: boolean, rejected: string[], missing: string[]) =>
    ok({ request_id: requestId, attachments_complete: complete, rejected, missing });
  if (report.state !== "uploading") {
    return report.state === "withdrawn" ? err(409, "This report was withdrawn") : done(true, [], []);
  }

  const files = await deps.store.files(requestId);
  const pageNos = await deps.store.pageNumbers(requestId);
  const rejected: string[] = [];
  const missing: string[] = [];
  const label = (f: StoredFile) => f.page_no === null ? f.role : `${f.role}:${f.page_no}`;
  const refuse = async (f: StoredFile, why: string) => {
    console.error(`[submit-request-app] file refused request_id=${requestId} file=${f.id} reason=${why}`);
    await deps.store.removeObject(f.storage_path);
    rejected.push(label(f));
  };

  // Sizes first, without reading: a missing or oversized file costs no download.
  const stored = await deps.store.objectSizes(requestId);
  let total = 0;
  for (const f of files) {
    const size = stored.get(f.storage_path);
    if (size === undefined) missing.push(label(f));
    else if (size === 0 || size > f.declared_size) await refuse(f, "size");
    else total += size;
  }
  if (missing.length || rejected.length) return done(false, rejected, missing);
  if (total > REPORT_MAX_BYTES) return err(413, "These pages are too large to send together");
  if (!(await deps.store.rateLimit(`app-script-c:${requestId}`, CONFIRM_READS_PER_HOUR, "1 hour"))) {
    return err(429, "Too many attempts. Please try again in an hour.");
  }

  // Files are read again on every confirm, so one swapped after an earlier check is still caught.
  let sizes: Map<number, { width: number; height: number }> | null = null;
  const pictures: { file: StoredFile; width: number; height: number }[] = [];
  const good: StoredFile[] = [];
  const hashes = new Map<number, string>();
  for (const f of [...files].sort((a, b) => Number(a.role !== "bundle") - Number(b.role !== "bundle"))) {
    const bytes = await deps.store.download(f.storage_path, f.declared_size);
    if (!bytes) { missing.push(label(f)); continue; }
    if (bytes.length === 0 || bytes.length > f.declared_size) { await refuse(f, "size"); continue; }
    if (f.role === "bundle") {
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); } catch { parsed = null; }
      const checked = validateBundle(parsed, pageNos);
      if (!checked.ok) { await refuse(f, checked.error); continue; }
      sizes = checked.value;
    } else {
      const jpeg = inspectJpeg(bytes);
      if (!jpeg) { await refuse(f, "not_jpeg"); continue; }
      if (jpeg.metadata) { await refuse(f, "metadata"); continue; }
      if (jpeg.width * jpeg.height > MAX_PIXELS || (f.role === "preview" && Math.max(jpeg.width, jpeg.height) > 1000)) {
        await refuse(f, "pixels");
        continue;
      }
      if (f.role === "page") pictures.push({ file: f, width: jpeg.width, height: jpeg.height });
    }
    hashes.set(f.id, await sha256Hex(bytes));
    good.push(f);
  }
  // The page picture must be the size the text reader saw, or the boxes do not line up.
  if (sizes) {
    for (const p of pictures) {
      const want = sizes.get(p.file.page_no!);
      if (!want || want.width !== p.width || want.height !== p.height) {
        await refuse(p.file, "dimensions");
        good.splice(good.indexOf(p.file), 1);
      }
    }
  }
  if (rejected.length || missing.length || good.length !== files.length || files.length !== pageNos.length * 2 + 1) {
    return done(false, rejected, missing);
  }

  for (const f of good) await deps.store.markConfirmed(f.id, hashes.get(f.id)!);
  if (await deps.store.markReceived(requestId)) {
    const m = receivedEmail(user.name || "there", requestId, pageNos.length, report.title);
    await deps.store.addSystemMessage(requestId, m.text).catch(() => false);
    if (user.email) {
      const sent = await deps.mail(user.email, m.subject, m.text, "applicant").catch(() => false);
      await deps.store.setReceivedEmail(requestId, sent ? "sent" : "failed");
    }
    if (deps.adminEmail) {
      const note = adminNoticeEmail(requestId);
      await deps.mail(deps.adminEmail, note.subject, note.text, "admin").catch(() => false);
    }
  }
  console.log(`[submit-request-app] ok action=confirm kind=script request_id=${requestId}`);
  return done(true, [], []);
}

/** Author only: the app's sent list, so a report can be followed and withdrawn. */
export async function listScript(deps: Deps, user: ScriptUser): Promise<Reply> {
  if (!(await deps.store.rateLimit(`app-script-l:${user.id}`, LISTS_PER_HOUR, "1 hour"))) {
    return err(429, "Too many attempts. Please try again in an hour.");
  }
  return ok({ reports: await deps.store.listOwn(user.id) });
}

/** Author only, final, safe to repeat. */
export async function withdrawScript(deps: Deps, user: ScriptUser, requestId: number): Promise<Reply> {
  const report = await own(deps, user, requestId);
  if (!report) return err(404, "Request not found");
  const first = report.state !== "withdrawn";
  if (first && !(await deps.store.withdraw(requestId))) return err(500, "Could not withdraw your report. Please try again.");
  // A failed removal stays queued for the daily clean-up; the withdrawal itself stands.
  const removed = await deps.store.deleteFiles(requestId);
  if (first) {
    const m = withdrawnEmail(user.name || "there", requestId);
    await deps.store.addSystemMessage(requestId, m.text).catch(() => false);
    if (user.email) await deps.mail(user.email, m.subject, m.text, "applicant").catch(() => false);
  }
  console.log(`[submit-request-app] ok action=withdraw request_id=${requestId} files_removed=${removed}`);
  return ok({ request_id: requestId, state: "withdrawn" });
}
