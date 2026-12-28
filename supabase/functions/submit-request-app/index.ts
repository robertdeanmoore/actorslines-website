// App-facing report API (WIP #269 P4.2, migrations 0040 to 0042). Called by the Android app with the
// member's own JWT; there is no Turnstile in the app, so the limits are per user (5 an hour, 20 a day).
//
//   { "action": "submit", "kind": "support"|"enhancement", "subject": "...", "description": "...",
//     "app_version": "...", "device_model": "...", "android_sdk": 34, "voice_note_only": false,
//     "attachments": [ { "kind": "image"|"audio", "mime": "image/png", "size": 12345 } ] }
//        Saves the report (service role) and returns one signed upload URL per declared attachment.
//        The request is visible to the admin at once; attachments_complete stays false until `confirm`.
//   { "action": "confirm", "request_id": 123 }
//        Checks each uploaded file (size and magic bytes against its declared type), removes any that
//        fail, and marks the request complete when every declared file arrived and passed.
//   { "action": "upload-urls", "request_id": 123 }
//        New signed upload URLs for the files not yet confirmed (a retry reuses the same request id).
//        Only this retry may overwrite an existing object; the first issue never can.
//
// After the insert, `submit` asks dispatch to triage the report (`triage-app`, service-role key, id only).
// Nothing from an attachment is sent to AI triage (decision D8). An expired or withdrawn licence does
// not stop a report (decision D3): only a signed-in, existing account is required.
// `kind: "script"` (WIP #255 P8), `withdraw` and `list` (the caller's own script reports) are handled in script_intake.ts; no AI triage for that kind.
// Secrets: BREVO_API_KEY, MAIL_FROM, REQUEST_NOTIFY_EMAIL (as in dispatch). Self-contained: imports
// nothing from outside this directory.

import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  CONFIRM_PER_HOUR, UPLOAD_URLS_PER_HOUR, SUBMIT_PER_DAY, SUBMIT_PER_HOUR,
  checkUploadedFile, confirmBucket, duplicateCandidateLimit, duplicateSinceIso, findDuplicate, kindLabel, mayReport,
  storagePathFor, submitBuckets, toRequestRow, uploadUrlsBucket, upsertForAction, validateSubmit,
  type AttachmentKind, type DuplicateCandidate, type RequestKind, type StoredAttachment,
} from "./policy.ts";
import { messageFields } from "./email_brand.ts";
import { confirmScript, listScript, submitScript, uploadUrlsScript, withdrawScript, type Deps, type ScriptUser } from "./script_intake.ts";
import { supabaseScriptStore } from "./script_store.ts";

const BUCKET = "request-attachments";
const SITE_URL = "https://actorslines.app";
const ALLOWED_ACTIONS = ["submit", "confirm", "upload-urls", "withdraw", "list"];
const ALLOWED_ORIGINS = new Set(["https://actorslines.app", "https://www.actorslines.app"]);

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://actorslines.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    Vary: "Origin",
  };
}

function triggerAppTriage(supabaseUrl: string, serviceKey: string, requestId: number) {
  const job = fetch(`${supabaseUrl}/functions/v1/dispatch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "triage-app", request_id: requestId }),
  }).then((r) => {
    if (!r.ok) console.error(`[submit-request-app] triage start failed status=${r.status}`);
    return r.body?.cancel();
  }).catch(() => console.error("[submit-request-app] triage start threw"));
  const edge = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (edge) return edge.waitUntil(job);
  return job;
}

async function readHeadBytes(body: ReadableStream<Uint8Array> | null, limit = 16): Promise<Uint8Array> {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const take = Math.min(value.byteLength, limit - total);
      chunks.push(take === value.byteLength ? value : value.subarray(0, take));
      total += take;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function parseTotalFromContentRange(header: string | null): number | null {
  if (!header) return null;
  const m = /\/(\d+)$/.exec(header.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

type ProbeResult =
  | { kind: "missing" }
  | { kind: "empty" }
  | { kind: "ok"; head: Uint8Array; size: number };

async function probeStorageObject(supabaseUrl: string, serviceKey: string, storagePath: string): Promise<ProbeResult> {
  const url = `${supabaseUrl}/storage/v1/object/authenticated/${BUCKET}/${storagePath}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      Range: "bytes=0-15",
    },
  });
  if (resp.status === 416) {
    await resp.body?.cancel().catch(() => {});
    return { kind: "empty" };
  }
  if (resp.status === 404) {
    await resp.body?.cancel().catch(() => {});
    return { kind: "missing" };
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    if (resp.status === 400 && errText.includes("not_found")) {
      return { kind: "missing" };
    }
    return { kind: "missing" };
  }
  const head = await readHeadBytes(resp.body, 16);
  const contentLen = Number(resp.headers.get("Content-Length") ?? "");
  const totalFromRange = resp.status === 206 ? parseTotalFromContentRange(resp.headers.get("Content-Range")) : null;
  const size = totalFromRange ?? (Number.isFinite(contentLen) && contentLen > 0 ? contentLen : head.length);
  return { kind: "ok", head, size };
}

type Admin = ReturnType<typeof createClient>;

/** True when the hit is allowed. Fails closed if the limiter itself errors. */
async function rateLimitOk(admin: Admin, bucket: string, max: number, windowSql: string): Promise<boolean> {
  const { data, error } = await admin.rpc("rate_limit_hit", { p_bucket: bucket, p_max: max, p_window: windowSql });
  if (error) {
    console.error(`[submit-request-app] rate_limit_hit failed code=${error.code ?? "unknown"}`);
    return false;
  }
  return data === true;
}

// "admin" mail (member free text) is text only (Holly C1); mail to a member is branded.
async function sendEmail(
  to: string, subject: string, text: string, audience: "applicant" | "admin",
): Promise<boolean> {
  const [fromName, fromEmail] =
    (Deno.env.get("MAIL_FROM") ?? "Actors Lines <hello@actorslines.app>")
      .match(/^(.*) <(.*)>$/)?.slice(1) ?? ["Actors Lines", "hello@actorslines.app"];
  const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: to }],
      ...messageFields({ subject, text }, audience),
    }),
  });
  if (!resp.ok) console.error(`[submit-request-app] brevo send failed status=${resp.status}`);
  return resp.ok;
}

type AttachmentRow = { id: number; kind: AttachmentKind; declared_mime: string; declared_size: number; storage_path: string };

/** Fresh signed upload URLs for the not-yet-confirmed files of a request. Never throws. */
async function uploadsFor(admin: Admin, requestId: number, upsert: boolean): Promise<{ uploads: unknown[]; failed: number }> {
  const { data } = await admin.from("request_attachments")
    .select("id, kind, declared_mime, declared_size, storage_path")
    .eq("request_id", requestId).eq("status", "pending").order("id");
  const uploads: unknown[] = [];
  let failed = 0;
  for (const a of (data ?? []) as AttachmentRow[]) {
    const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(a.storage_path, { upsert });
    if (error || !signed) {
      console.error(`[submit-request-app] signed upload url failed attachment=${a.id}`);
      failed++;
      continue;
    }
    uploads.push({
      attachment_id: a.id, kind: a.kind, content_type: a.declared_mime, max_bytes: a.declared_size,
      path: a.storage_path, signed_url: signed.signedUrl, token: signed.token,
    });
  }
  return { uploads, failed };
}

Deno.serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (status: number, payload: unknown) =>
    new Response(JSON.stringify(payload), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const fail = (status: number, message: string) => {
    console.error(`[submit-request-app] ${status} ${message}`);
    return json(status, { error: message });
  };
  if (req.method !== "POST") return fail(405, "POST only");

  let action: string | undefined;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail(400, "Invalid request body");
    action = body.action;
    if (!ALLOWED_ACTIONS.includes(action ?? "")) return fail(400, "Unknown action");

    // Identify the caller from their JWT. No JWT or an invalid one: 401, nothing else runs.
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
    );
    const { data: { user } } = await supabase.auth.getUser();
    if (!mayReport(user)) return fail(401, "Not signed in");
    const userId = user!.id;

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Script problem reports (WIP #255 P8) have their own rules, tables and bucket, and never reach AI triage.
    const scriptDeps = (): Deps => ({
      store: supabaseScriptStore(admin, Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!),
      mail: sendEmail,
      adminEmail: Deno.env.get("REQUEST_NOTIFY_EMAIL") ?? null,
      now: () => Date.now(),
      uuid: () => crypto.randomUUID(),
    });
    const scriptUser = async (): Promise<ScriptUser> => {
      const { data } = await admin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
      return { id: userId, email: user!.email, name: (data as { display_name?: string } | null)?.display_name };
    };
    if (action === "list") {
      const r = await listScript(scriptDeps(), await scriptUser());
      return json(r.status, r.body);
    }
    if (action === "submit" && body.kind === "script") {
      const r = await submitScript(scriptDeps(), await scriptUser(), body);
      return json(r.status, r.body);
    }

    if (action === "submit") {
      const v = validateSubmit(body);
      if (!v.ok) return fail(400, v.error);
      const report = v.value;

      // Double tap (EC3.1): same author, subject and description within 2 minutes returns the same
      // request; a voice-note-only report must also declare the same files (findDuplicate).
      // Checked before the rate limit so a double tap does not use up a slot.
      const { data: candidates } = await admin.from("enhancement_requests").select("id, created_at, voice_note_only")
        .eq("author_id", userId).eq("source", "app").neq("kind", "script").eq("title", report.subject).eq("goal", report.description)
        .gte("created_at", duplicateSinceIso(Date.now())).order("created_at", { ascending: false })
        .limit(duplicateCandidateLimit(report.voiceNoteOnly));
      const candidateList = (candidates ?? []) as DuplicateCandidate[];
      const storedFiles = new Map<number, StoredAttachment[]>();
      if (report.voiceNoteOnly && candidateList.length > 0) {
        const { data: files } = await admin.from("request_attachments").select("request_id, kind, declared_mime, declared_size")
          .in("request_id", candidateList.map((c) => c.id));
        for (const f of (files ?? []) as (StoredAttachment & { request_id: number })[]) {
          storedFiles.set(f.request_id, [...(storedFiles.get(f.request_id) ?? []), f]);
        }
      }
      const dupe = findDuplicate(report, candidateList, (id) => storedFiles.get(id) ?? [], Date.now());
      if (dupe) {
        const again = await uploadsFor(admin, dupe.id, upsertForAction("submit"));
        return json(200, { ok: true, request_id: dupe.id, duplicate: true, uploads: again.uploads });
      }

      const buckets = submitBuckets(userId);
      const allowed = await rateLimitOk(admin, buckets.hour, SUBMIT_PER_HOUR, "1 hour")
        && await rateLimitOk(admin, buckets.day, SUBMIT_PER_DAY, "1 day");
      if (!allowed) return fail(429, "Too many reports in a short time. Please try again later.");

      const { data: created, error: insErr } = await admin
        .from("enhancement_requests").insert(toRequestRow(userId, report)).select("id").single();
      if (insErr || !created) {
        console.error(`[submit-request-app] request insert failed code=${insErr?.code ?? "unknown"}`);
        return fail(500, "Could not save your report");
      }

      let attachmentRowsFailed = 0;
      for (const a of report.attachments) {
        const path = storagePathFor(created.id, crypto.randomUUID(), a.mime);
        const { error } = path
          ? await admin.from("request_attachments").insert({
            request_id: created.id, owner_id: userId, kind: a.kind, declared_mime: a.mime, declared_size: a.size, storage_path: path,
          })
          : { error: { code: "bad_path" } };
        if (error) {
          console.error(`[submit-request-app] attachment row failed code=${error.code ?? "unknown"}`);
          attachmentRowsFailed++;
        }
      }
      const { uploads, failed } = await uploadsFor(admin, created.id, upsertForAction("submit"));

      // AC4.8: start AI triage for this report, unless an audio attachment is declared (NAS audio
      // worker handles transcription + evaluation after confirm).
      const hasAudio = report.attachments.some((a) => a.kind === "audio");
      if (!hasAudio) {
        const triageJob = triggerAppTriage(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, created.id);
        if (triageJob) await triageJob;
      }

      // Tell Robert. A mail failure must never lose the report.
      const notify = Deno.env.get("REQUEST_NOTIFY_EMAIL");
      if (notify) {
        const label = kindLabel(report.kind as RequestKind);
        const subjectLine = report.subject.replace(/[\r\n]+/g, " ").slice(0, 80);
        await sendEmail(
          notify,
          `New ${label.toLowerCase()} request #${created.id} [${label}] (app): ${subjectLine}`,
          `A tester sent a report from the Android app.\n\nType: ${label}\nSubject: ${report.subject}\n` +
          `Attachments declared: ${report.attachments.length}\n` +
          (report.voiceNoteOnly ? "Voice note only: the audio file is the report.\n" : "") +
          `\n${report.description.slice(0, 600)}\n\n` +
          `Review it: ${SITE_URL}/admin/requests/${created.id}\n`,
          "admin",
        ).catch(() => console.error("[submit-request-app] notify email threw"));
      } else {
        console.error("[submit-request-app] REQUEST_NOTIFY_EMAIL not configured; skipping notify email");
      }

      console.log(`[submit-request-app] ok action=submit request_id=${created.id} attachments=${report.attachments.length}`);
      return json(200, {
        ok: true, request_id: created.id, duplicate: false, uploads,
        upload_problems: attachmentRowsFailed + failed,
      });
    }

    // confirm and upload-urls act on the caller's own request only; anything else looks like "not found".
    const requestId = body.request_id;
    if (!Number.isInteger(requestId) || requestId <= 0) return fail(400, "request_id required");
    const { data: own } = await admin.from("enhancement_requests").select("id, kind")
      .eq("id", requestId).eq("author_id", userId).in("source", ["app", "web"]).maybeSingle();
    if (!own) return fail(404, "Request not found");
    const isScript = (own as { kind?: string }).kind === "script";
    if (action === "withdraw" && !isScript) return fail(400, "Only a script report can be withdrawn here");

    if (action === "upload-urls") {
      if (!(await rateLimitOk(admin, uploadUrlsBucket(userId), UPLOAD_URLS_PER_HOUR, "1 hour"))) {
        return fail(429, "Too many attempts. Please try again later.");
      }
      if (isScript) {
        const r = await uploadUrlsScript(scriptDeps(), await scriptUser(), requestId);
        return json(r.status, r.body);
      }
      const { uploads, failed } = await uploadsFor(admin, requestId, upsertForAction("upload-urls"));
      return json(200, { ok: true, request_id: requestId, uploads, upload_problems: failed });
    }

    // Withdrawing is never rate limited.
    if (action === "withdraw") {
      const r = await withdrawScript(scriptDeps(), await scriptUser(), requestId);
      return json(r.status, r.body);
    }

    // confirm
    if (!(await rateLimitOk(admin, confirmBucket(userId), CONFIRM_PER_HOUR, "1 hour"))) {
      return fail(429, "Too many attempts. Please try again later.");
    }
    if (isScript) {
      const r = await confirmScript(scriptDeps(), await scriptUser(), requestId);
      return json(r.status, r.body);
    }
    const { data: rows } = await admin.from("request_attachments")
      .select("id, kind, declared_mime, declared_size, storage_path, status").eq("request_id", requestId).order("id");
    const confirmed: string[] = [];
    const rejected: string[] = [];
    const missing: string[] = [];
    let unconfirmed = 0;
    let hadAudio = false;
    let confirmedAudio = false;
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    for (const a of (rows ?? []) as (AttachmentRow & { status: string })[]) {
      if (a.kind === "audio") hadAudio = true;
      if (a.status === "expunged") continue;
      if (a.status === "confirmed") {
        if (a.kind === "audio") confirmedAudio = true;
        confirmed.push(a.kind);
        continue;
      }
      if (a.status === "rejected") { rejected.push(a.kind); continue; }
      const probe = await probeStorageObject(supabaseUrl, serviceKey, a.storage_path);
      if (probe.kind === "missing") { missing.push(a.kind); unconfirmed++; continue; }
      const verdict = probe.kind === "empty"
        ? ({ ok: false, reason: "empty" } as const)
        : checkUploadedFile({ kind: a.kind, mime: a.declared_mime, size: a.declared_size }, probe.head, probe.size);
      if (verdict.ok) {
        await admin.from("request_attachments").update({ status: "confirmed", confirmed_at: new Date().toISOString() }).eq("id", a.id);
        if (a.kind === "audio") confirmedAudio = true;
        confirmed.push(a.kind);
      } else {
        // AC4.7: a file that does not match its declared type or size is removed and never served.
        const { error: rmErr } = await admin.storage.from(BUCKET).remove([a.storage_path]);
        if (rmErr) console.error(`[submit-request-app] remove failed attachment=${a.id}`);
        await admin.from("request_attachments").update({ status: "rejected" }).eq("id", a.id);
        console.error(`[submit-request-app] file refused attachment=${a.id} reason=${verdict.reason}`);
        rejected.push(a.kind);
      }
    }
    const complete = unconfirmed === 0 && rejected.length === 0;
    await admin.from("enhancement_requests").update({ attachments_complete: complete }).eq("id", requestId);
    if (unconfirmed === 0 && hadAudio && !confirmedAudio) {
      const triageJob = triggerAppTriage(supabaseUrl, serviceKey, requestId);
      if (triageJob) await triageJob;
    }
    console.log(`[submit-request-app] ok action=confirm request_id=${requestId} complete=${complete}`);
    return json(200, { ok: true, request_id: requestId, attachments_complete: complete, confirmed, rejected, missing });
  } catch (e) {
    console.error(`[submit-request-app] unhandled error action=${action ?? "unknown"}`, e instanceof Error ? e.name : "unknown");
    return fail(500, "Unexpected error");
  }
});
