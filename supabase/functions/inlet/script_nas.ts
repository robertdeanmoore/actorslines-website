// What the three script routes do once the signature is accepted (WIP #255 P8.5). Callers: the NAS
// collecting container only (script_routes.ts). No author id, name or email is ever selected, so none can
// leave. Logs carry request numbers and fixed words only.
//
// "Purge" (Holly ruling 6): when purge_requested_at is set the NAS deletes its copy at once and says "purged".
// Only then is the member told the pages are deleted (wording file 2.2a), and only once.
//
// Repeat-safe by design (there is no replay cache): pending and status only read; confirm "received" sets the
// same state again and removes files already gone; confirm "refused" applies only to the exact hand-off the
// NAS was given (its handoff_at), so a repeat cannot undo a later approval.

export interface NasDeps {
  supabaseUrl: string;
  serviceKey: string;
  fetchFn: typeof fetch;
  /** Member email; unset or false = recorded as failed, for Robert to resend. */
  mail?: (to: string, subject: string, text: string) => Promise<boolean>;
}

export const MAX_SCRIPT_PENDING = 3;
/** Read past reports that cannot be served, so they never hide the ones behind them. */
export const SCRIPT_PENDING_SCAN = 25;
export const MAX_STATUS_IDS = 200;
export const MAX_PURGE = 50;
export const SCRIPT_URL_TTL_SECONDS = 300;
export const REFUSAL_CODES = ["hash", "type", "size", "image", "schema", "dimensions", "files"];
const BUCKET = "script-reports";
const SITE_URL = "https://actorslines.app";

const PENDING_SELECT = "request_id,handoff_at,contract_version,edition,consent_version,consent_at,received_at," +
  "delete_by,page_count,enhancement_requests(title,goal,app_version,device_model,android_sdk)," +
  "script_report_pages(page_no,printed_page,page_checks)," +
  "script_report_files(role,page_no,declared_size,storage_path,status,sha256)";

type FileRow = {
  role: string; page_no: number | null; declared_size: number; storage_path: string; status: string; sha256: string | null;
};
type PendingRow = {
  request_id: number; handoff_at: string; contract_version: number; edition: string | null; consent_version: string;
  consent_at: string; received_at: string; delete_by: string; page_count: number;
  enhancement_requests: {
    title: string; goal: string; app_version: string | null; device_model: string | null; android_sdk: number | null;
  } | null;
  script_report_pages: { page_no: number; printed_page: string | null; page_checks: Record<string, unknown> }[];
  script_report_files: FileRow[];
};

export type NasReply = { status: number; body: Record<string, unknown> };
const reply = (body: Record<string, unknown>, status = 200): NasReply => ({ status, body });
const upstream = () => reply({ error: "upstream" }, 502);
const badRequest = () => reply({ error: "bad request" }, 400);
const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 1e12;

const headers = (d: NasDeps) => ({
  apikey: d.serviceKey, Authorization: `Bearer ${d.serviceKey}`, "Content-Type": "application/json",
});

/** Throws on any failure: a half-read answer must never look like "nothing there". */
async function rows<T>(d: NasDeps, path: string, init: RequestInit = {}): Promise<T[]> {
  const res = await d.fetchFn(`${d.supabaseUrl}/rest/v1/${path}`, {
    ...init, headers: { ...headers(d), Prefer: "return=representation" },
  });
  if (!res.ok) throw new Error(`db ${res.status}`);
  const out = await res.json();
  if (!Array.isArray(out)) throw new Error("db shape");
  return out as T[];
}

async function signedUrls(d: NasDeps, paths: string[]): Promise<Map<string, string>> {
  const res = await d.fetchFn(`${d.supabaseUrl}/storage/v1/object/sign/${BUCKET}`, {
    method: "POST", headers: headers(d), body: JSON.stringify({ expiresIn: SCRIPT_URL_TTL_SECONDS, paths }),
  });
  if (!res.ok) throw new Error(`sign ${res.status}`);
  const out = new Map<string, string>();
  for (const item of (await res.json()) as { path?: string; signedURL?: string | null }[]) {
    if (item.path && item.signedURL) out.set(item.path, `${d.supabaseUrl}/storage/v1${item.signedURL}`);
  }
  return out;
}

/** A handed-off report that can never be served goes back to Robert's queue, where he sees why. */
async function sendBack(d: NasDeps, r: PendingRow): Promise<void> {
  console.error(`[inlet] script-pending files missing request_id=${r.request_id}`);
  await rows(
    d,
    `script_reports?request_id=eq.${r.request_id}&nas_received_at=is.null&handoff_at=eq.${encodeURIComponent(r.handoff_at)}`,
    { method: "PATCH", body: JSON.stringify({ handoff_at: null, nas_refusal: "files" }) },
  );
}

async function pending(d: NasDeps): Promise<NasReply> {
  const found = await rows<PendingRow>(
    d,
    `script_reports?select=${PENDING_SELECT}&handoff_at=not.is.null&nas_received_at=is.null` +
      `&state=in.(received,looking)&purge_requested_at=is.null&order=handoff_at.asc&limit=${SCRIPT_PENDING_SCAN}`,
  );
  const items: Record<string, unknown>[] = [];
  for (const r of found) {
    if (items.length >= MAX_SCRIPT_PENDING) break;
    const files = r.script_report_files.filter((f) => f.status === "confirmed");
    if (!r.enhancement_requests || files.length !== r.page_count * 2 + 1) {
      await sendBack(d, r);
      continue;
    }
    const urls = await signedUrls(d, files.map((f) => f.storage_path));
    if (files.some((f) => !urls.has(f.storage_path))) {
      await sendBack(d, r);
      continue;
    }
    const req = r.enhancement_requests;
    const pages = [...r.script_report_pages].sort((a, b) => a.page_no - b.page_no);
    const problems = new Set<string>();
    for (const p of pages) {
      const list = p.page_checks.problems;
      if (Array.isArray(list)) for (const x of list) if (typeof x === "string") problems.add(x);
    }
    items.push({
      request_id: r.request_id,
      handoff_at: r.handoff_at,
      contract_version: r.contract_version,
      received_at: r.received_at,
      delete_by: r.delete_by,
      title: req.title,
      edition: r.edition,
      description: req.goal,
      problems: [...problems].sort(),
      page_count: r.page_count,
      pages: pages.map((p) => ({ page_no: p.page_no, printed_page: p.printed_page, page_checks: p.page_checks })),
      app_version: req.app_version,
      device_model: req.device_model,
      android_sdk: req.android_sdk,
      consent_version: r.consent_version,
      consent_at: r.consent_at,
      request_url: `${SITE_URL}/admin/requests/${r.request_id}`,
      files: files.map((f) => ({
        role: f.role, page_no: f.page_no, size: f.declared_size, sha256: f.sha256, url: urls.get(f.storage_path),
      })),
    });
  }
  // Listed until the NAS answers, whether or not it still holds anything, so a lost answer is asked again.
  const purge = await rows<{ request_id: number }>(
    d, `script_reports?select=request_id&purge_requested_at=not.is.null&purged_at=is.null&limit=${MAX_PURGE}`);
  console.log(`[inlet] script-pending items=${items.length} purge=${purge.length}`);
  return reply({ items, purge: purge.map((r) => r.request_id) });
}

type StateRow = {
  request_id: number; state: string; handoff_at: string | null; nas_received_at: string | null;
  closed_at: string | null; delete_by: string | null; purge_requested_at: string | null;
};
const STATE_SELECT = "request_id,state,handoff_at,nas_received_at,closed_at,delete_by,purge_requested_at";

/** What the NAS should do with its copy: anything but "live" (and "unknown") deletes it. */
export function nasStatus(state: string, purgeRequested: string | null = null): "live" | "withdrawn" | "expired" | "purge" {
  if (state === "withdrawn") return "withdrawn";
  if (purgeRequested) return "purge";
  return state === "closed_no_fix" ? "expired" : "live";
}

/** Rows go first (which queues their paths), then the objects. A failed removal is retried by the daily job. */
async function removeFiles(d: NasDeps, requestId: number): Promise<void> {
  const gone = await rows<{ storage_path: string }>(
    d, `script_report_files?request_id=eq.${requestId}&select=storage_path`, { method: "DELETE" });
  if (gone.length === 0) return;
  const res = await d.fetchFn(`${d.supabaseUrl}/storage/v1/object/${BUCKET}`, {
    method: "DELETE", headers: headers(d), body: JSON.stringify({ prefixes: gone.map((r) => r.storage_path) }),
  });
  if (!res.ok) console.error(`[inlet] script-confirm object removal queued request_id=${requestId}`);
}

/**
 * For a purge the member is told the pages are deleted, so it must be true of the website too: list the report's
 * folder, remove what is there and look again. Any doubt throws, so purged_at stays empty, no email goes and the
 * NAS asks again. The folder itself is the truth: rows may already be gone after an earlier failed removal.
 */
async function removeAllOfReport(d: NasDeps, requestId: number): Promise<void> {
  await removeFiles(d, requestId);
  const list = async () => {
    const res = await d.fetchFn(`${d.supabaseUrl}/storage/v1/object/list/${BUCKET}`, {
      method: "POST", headers: headers(d), body: JSON.stringify({ prefix: `script/${requestId}`, limit: 1000 }),
    });
    if (!res.ok) throw new Error(`list ${res.status}`);
    const out = await res.json();
    if (!Array.isArray(out)) throw new Error("list shape");
    return (out as { name: string }[]).map((o) => `script/${requestId}/${o.name}`);
  };
  const left = await list();
  if (left.length === 0) return;
  const res = await d.fetchFn(`${d.supabaseUrl}/storage/v1/object/${BUCKET}`, {
    method: "DELETE", headers: headers(d), body: JSON.stringify({ prefixes: left }),
  });
  if (!res.ok) throw new Error(`remove ${res.status}`);
  if ((await list()).length > 0) throw new Error("objects remain");
}

async function confirm(d: NasDeps, body: Record<string, unknown>, now: Date): Promise<NasReply> {
  const { request_id: id, result, code, handoff_at: handoff } = body;
  if (!isId(id) || (result !== "received" && result !== "refused" && result !== "purged")) return badRequest();
  if (result === "refused" &&
    (!REFUSAL_CODES.includes(code as string) || typeof handoff !== "string" || Number.isNaN(Date.parse(handoff)))) {
    return badRequest();
  }
  const read = async () =>
    (await rows<StateRow>(d, `script_reports?request_id=eq.${id}&select=${STATE_SELECT}`))[0];
  const report = await read();
  if (result === "purged" && report) return purged(d, report, now);
  if (!report) {
    const deleted = await rows<{ request_id: number }>(
      d, `script_report_deletions?request_id=eq.${id}&select=request_id`);
    return deleted.length ? reply({ ok: true, status: "deleted" }) : reply({ error: "not found" }, 404);
  }
  if (nasStatus(report.state, report.purge_requested_at) !== "live") {
    return reply({ ok: true, status: nasStatus(report.state, report.purge_requested_at) });
  }

  if (result === "refused") {
    if (report.nas_received_at) return reply({ error: "conflict" }, 409);
    // Back to Robert's queue: the website copy stays, the code says why.
    await rows(
      d,
      `script_reports?request_id=eq.${id}&nas_received_at=is.null&handoff_at=eq.${encodeURIComponent(handoff as string)}`,
      { method: "PATCH", body: JSON.stringify({ handoff_at: null, nas_refusal: code }) },
    );
    console.warn(`[inlet] script-confirm refused request_id=${id} code=${code}`);
    return reply({ ok: true, status: "live" });
  }

  if (!report.nas_received_at) {
    const done = await rows(
      d,
      `script_reports?request_id=eq.${id}&handoff_at=not.is.null&nas_received_at=is.null&state=in.(received,looking)`,
      { method: "PATCH", body: JSON.stringify({ nas_received_at: now.toISOString(), state: "looking", nas_refusal: null }) },
    );
    if (done.length === 0) {
      // Changed under us (withdrawn, or a second confirm got there first): look again, delete nothing blindly.
      const again = await read();
      if (!again) return reply({ ok: true, status: "deleted" });
      const now2 = nasStatus(again.state, again.purge_requested_at);
      if (now2 !== "live") return reply({ ok: true, status: now2 });
      if (!again.nas_received_at) return reply({ error: "conflict" }, 409);
    }
  }
  await removeFiles(d, id);
  console.log(`[inlet] script-confirm received request_id=${id}`);
  return reply({ ok: true, status: "live" });
}

type PurgedRow = {
  author_id: string; state: string; reject_reasons: string[] | null; nas_received_at: string | null;
  enhancement_requests: { title: string } | null;
};

/** Wording file 2.2a. No title in the subject. */
export function personalDetailsEmail(
  name: string, id: number, title: string, onOurServer: boolean,
): { subject: string; text: string } {
  const snapshots = onOurServer ? "System snapshots may hold a copy for up to 7 days more.\n\n" : "";
  return {
    subject: `Your script report, number ${id}: please send it again`,
    text: `Hello ${name},\n\nThank you for your report about "${title}". We looked at the pages, but we cannot work from ` +
      "them as they are.\n\nAt least one page shows someone's personal details, so we have deleted the pages and will " +
      "not work from them. Please send the report again without that page, or with those details covered before you " +
      "scan it.\n\nThe app does not keep a copy after you send a report. Import the script again first, then tap " +
      `Report this import.\n\n${snapshots}Your report is here: ${SITE_URL}/requests/${id}\n\nRobert\nActors Lines`,
  };
}

async function purged(d: NasDeps, report: StateRow, now: Date): Promise<NasReply> {
  const id = report.request_id;
  if (!report.purge_requested_at) return reply({ error: "conflict" }, 409);
  await removeAllOfReport(d, id);
  await rows(d, `script_reports?request_id=eq.${id}&purge_requested_at=not.is.null&purged_at=is.null`,
    { method: "PATCH", body: JSON.stringify({ purged_at: now.toISOString() }) });
  // Claim the held email before sending, as "failed": a repeat cannot send twice, and a crash between here
  // and the send leaves it where Robert sees it and can resend.
  const claimed = await rows<PurgedRow>(
    d,
    `script_reports?request_id=eq.${id}&email_outcome=eq.held&state=eq.scan_redo` +
      "&reject_reasons=cs.{personal_details}" +
      "&select=author_id,state,reject_reasons,nas_received_at,enhancement_requests(title)",
    { method: "PATCH", body: JSON.stringify({ email_outcome: "failed" }) },
  );
  if (claimed.length) await tellMember(d, id, claimed[0]);
  console.log(`[inlet] script-confirm purged request_id=${id}`);
  return reply({ ok: true, status: "purged" });
}

/** Never fails the confirm: the pages are gone either way. */
async function tellMember(d: NasDeps, id: number, r: PurgedRow): Promise<void> {
  try {
    const profile = await rows<{ display_name: string | null }>(d, `profiles?id=eq.${r.author_id}&select=display_name`);
    const mail = personalDetailsEmail(
      profile[0]?.display_name || "there", id, r.enhancement_requests?.title ?? "", r.nas_received_at !== null);
    await rows(d, "request_messages", {
      method: "POST", body: JSON.stringify({ request_id: id, author_kind: "system", body: mail.text }),
    });
    const res = await d.fetchFn(`${d.supabaseUrl}/auth/v1/admin/users/${r.author_id}`, { headers: headers(d) });
    const email = res.ok ? ((await res.json()) as { email?: string }).email : null;
    if (email && d.mail && await d.mail(email, mail.subject, mail.text)) {
      await rows(d, `script_reports?request_id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ email_outcome: "sent" }) });
    }
  } catch {
    console.error(`[inlet] purge notice failed request_id=${id}`);
  }
}

/** Reports finished per status call, so the call ends well inside the NAS's 60 second limit. */
export const MAX_LEFTOVERS = 5;
/** No further report is started after this long, however slow storage is. */
export const LEFTOVERS_BUDGET_MS = 15_000;

/** Which of these reports still have a website copy: a folder in storage, or file rows. Two calls, however many. */
async function withWebsiteCopy(d: NasDeps, ids: number[]): Promise<Set<number>> {
  const left = await rows<{ request_id: number }>(d, `script_report_files?request_id=in.(${ids.join(",")})&select=request_id`);
  const res = await d.fetchFn(`${d.supabaseUrl}/storage/v1/object/list/${BUCKET}`, {
    method: "POST", headers: headers(d), body: JSON.stringify({ prefix: "script", limit: 1000 }),
  });
  if (!res.ok) throw new Error(`list ${res.status}`);
  const folders = await res.json();
  if (!Array.isArray(folders)) throw new Error("list shape");
  return new Set([...left.map((r) => r.request_id), ...(folders as { name: string }[]).map((f) => Number(f.name))]);
}

/**
 * "received" marks the report before it removes the website copy, and a marked report is never offered again.
 * If removing the rows or the stored files failed, this finishes it on the NAS's status calls: the storage
 * folder is what is checked, so files whose rows are already gone are found too. A few per call, taken longest
 * ago first; the next call carries on. A failure here never fails the call.
 */
async function removeLeftovers(d: NasDeps, found: StateRow[]): Promise<void> {
  const taken = found.filter((r) => r.nas_received_at !== null)
    .sort((a, b) => Date.parse(a.nas_received_at!) - Date.parse(b.nas_received_at!));
  if (taken.length === 0) return;
  const started = Date.now();
  let unfinished: number[];
  try {
    const left = await withWebsiteCopy(d, taken.map((r) => r.request_id));
    unfinished = taken.map((r) => r.request_id).filter((id) => left.has(id));
  } catch {
    console.error("[inlet] script-status website copies not checked");
    return;
  }
  for (const id of unfinished.slice(0, MAX_LEFTOVERS)) {
    if (Date.now() - started > LEFTOVERS_BUDGET_MS) return;
    try {
      await removeAllOfReport(d, id);
    } catch {
      console.error(`[inlet] script-status website copy not removed yet request_id=${id}`);
    }
  }
}

async function status(d: NasDeps, body: Record<string, unknown>): Promise<NasReply> {
  const ids = body.request_ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_STATUS_IDS || !ids.every(isId)) return badRequest();
  const inList = `request_id=in.(${ids.join(",")})`;
  const found = await rows<StateRow>(d, `script_reports?${inList}&select=${STATE_SELECT}`);
  const deleted = await rows<{ request_id: number }>(d, `script_report_deletions?${inList}&select=request_id`);
  const gone = new Set(deleted.map((r) => r.request_id));
  const byId = new Map(found.map((r) => [r.request_id, r]));
  await removeLeftovers(d, found);
  console.log(`[inlet] script-status asked=${ids.length}`);
  return reply({
    reports: ids.map((id) => {
      const r = byId.get(id);
      if (r) return { request_id: id, status: nasStatus(r.state, r.purge_requested_at), closed_at: r.closed_at, delete_by: r.delete_by };
      return { request_id: id, status: gone.has(id) ? "deleted" : "unknown" };
    }),
  });
}

export async function runScriptRoute(d: NasDeps, route: string, body: string, now: Date): Promise<NasReply> {
  try {
    if (route === "script-pending") return await pending(d);
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return badRequest();
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return badRequest();
    const obj = parsed as Record<string, unknown>;
    return route === "script-confirm" ? await confirm(d, obj, now) : await status(d, obj);
  } catch {
    console.error(`[inlet] ${route} upstream failure`);
    return upstream();
  }
}
