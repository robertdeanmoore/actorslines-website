// Inlet pipe core: bearer auth + routes against PostgREST, with fetch injected for tests.
// Deployed with --no-verify-jwt: the bearer is INLET_TOKEN, not a user JWT.
// Design: RobLife WIP #272 (01-spec.md, 03-holly-security-intake.md). Docs: docs/features/inlet.md.
//
// Hard rules: explicit column list (never select *), output built field by field so author identity
// and prior private admin prompts cannot leak even if the database returned them, logs hold counts,
// submission_id, and status codes only.

import { handleScriptRoute, SCRIPT_ROUTES } from "./script_routes.ts";

// Script problem reports (kind 'script', WIP #255 P8) never leave through these routes: they would be filed
// as a defect or enhancement and read by an AI step. Filtered inside each query, so waiting rows cannot fill a
// limit and hide normal work, and dropped again in code. An inner join tests the request's own kind, not the
// dispatch's.
export const NOT_SCRIPT_EMBED = "enhancement_requests!inner(kind)";
export const NOT_SCRIPT_EMBED_FILTER = "&enhancement_requests.kind=neq.script";
export const NOT_SCRIPT_FILTER = "&kind=neq.script";
const isScript = (r: { kind?: string | null }) => r.kind === "script";

export const DISPATCH_COLUMNS =
  "submission_id,request_id,kind,admin_prompt,status,linked_refs,created_at";
export const REQUEST_COLUMNS =
  "id,kind,title,goal,where_in_app,how_it_works,usage_frequency,extra_notes,voice_note_only,status,source,app_version,device_model,android_sdk,ready_at,created_at,inlet_acked_at";
export const REPORT_COLUMNS = "report_md,created_at";
export const BOARD_COLUMNS = "summary,published_at";
export const DEV_NOTE_COLUMNS = "body,created_at";
export const MESSAGE_COLUMNS = "author_kind,body,created_at";

export const REQUEST_EMBED_SELECT =
  `${REQUEST_COLUMNS},ai_reports(${REPORT_COLUMNS}),board_posts(${BOARD_COLUMNS}),dev_notes(${DEV_NOTE_COLUMNS}),request_messages(${MESSAGE_COLUMNS})`;

export const MAX_PENDING = 20;
export const MAX_AUDIO_PENDING = 10;
export const AUDIO_SIGNED_URL_TTL_SECONDS = 300;
const SCAN_LIMIT = 500; // legacy ready_for_dev rows scanned; PostgREST cannot compare two columns, so filter here
const MAX_ACK_ITEMS = 50;
export const MAX_LINKED_REFS = 20;
const MAX_BODY_BYTES = 8 * 1024;
export const AUDIO_RESULT_MAX_BODY_BYTES = 64 * 1024;
export const MAX_REPORT_MD_LEN = 32_768;
export const MAX_SUMMARY_DRAFT_LEN = 2_000;
const MAX_REF_LEN = 32;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LINK_REF_RE = /^(DEF[0-9]{1,6}|WIP #[0-9]{1,6})$/;
export const AUDIO_CLASSIFICATIONS = ["voice", "non_voice", "failed"] as const;
export type AudioClassification = (typeof AUDIO_CLASSIFICATIONS)[number];

export interface InletDeps {
  token: string | undefined;
  supabaseUrl: string;
  serviceKey: string;
  fetchFn: typeof fetch;
  now?: () => Date;
  /** Public half of the NAS container's key for the script routes; unset = those routes are closed. */
  scriptPublicKey?: string | undefined;
  /** Member email from the script routes (purge notice). */
  mail?: (to: string, subject: string, text: string) => Promise<boolean>;
}

let unauthorizedCount = 0;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function digest(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}

// Constant-time: compare fixed-length SHA-256 digests, so length and content differences cost the same.
export async function tokenMatches(presented: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(presented), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function bearer(req: Request): string {
  const h = req.headers.get("Authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown | null> {
  const text = await req.text();
  if (text.length === 0) return null;
  if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
export const isValidLinkRef = (v: unknown): v is string =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= MAX_REF_LEN &&
  !/[\r\n]/.test(v) &&
  LINK_REF_RE.test(v);

interface DispatchRow {
  submission_id: string;
  request_id: number;
  kind: "defect" | "enhancement";
  admin_prompt: string;
  status: string;
  linked_refs?: string[] | null;
  created_at: string;
}

interface RequestRow {
  id: number;
  kind?: string | null;
  title: string;
  goal: string;
  where_in_app: string;
  how_it_works: string;
  usage_frequency: string;
  extra_notes: string;
  voice_note_only?: boolean | null;
  status: string;
  source?: string | null;
  app_version?: string | null;
  device_model?: string | null;
  android_sdk?: number | null;
  ready_at: string | null;
  created_at: string;
  inlet_acked_at: string | null;
  ai_reports?: { report_md: string; created_at: string }[] | null;
  board_posts?: { summary: string; published_at: string }[] | { summary: string; published_at: string } | null;
  dev_notes?: { body: string; created_at: string }[] | null;
  request_messages?: { author_kind: string; body: string; created_at: string }[] | null;
}

export function isPending(r: Pick<RequestRow, "status" | "ready_at" | "inlet_acked_at">): boolean {
  if (r.status !== "ready_for_dev" || !r.ready_at) return false;
  if (!r.inlet_acked_at) return true;
  return Date.parse(r.inlet_acked_at) < Date.parse(r.ready_at);
}

function buildRequestFields(r: RequestRow) {
  const latestReport = (r.ai_reports ?? [])
    .slice()
    .sort((x, y) => (x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : 0))[0];

  const boardPost = Array.isArray(r.board_posts) ? r.board_posts[0] : r.board_posts;

  const devNotes = (r.dev_notes ?? [])
    .slice()
    .sort((x, y) => (x.created_at > y.created_at ? 1 : x.created_at < y.created_at ? -1 : 0))
    .map((n) => ({ body: n.body, created_at: n.created_at }));

  const messages = (r.request_messages ?? [])
    .slice()
    .sort((x, y) => (x.created_at > y.created_at ? 1 : x.created_at < y.created_at ? -1 : 0))
    .map((m) => ({ author_kind: m.author_kind, body: m.body, created_at: m.created_at }));

  return {
    id: r.id,
    request_id: r.id,
    request_kind: r.kind ?? "enhancement",
    title: r.title,
    goal: r.goal,
    where_in_app: r.where_in_app,
    how_it_works: r.how_it_works,
    usage_frequency: r.usage_frequency,
    extra_notes: r.extra_notes,
    voice_note_only: r.voice_note_only ?? false,
    status: r.status,
    source: r.source ?? "web",
    app_version: r.app_version ?? null,
    device_model: r.device_model ?? null,
    android_sdk: r.android_sdk ?? null,
    ready_at: r.ready_at,
    created_at: r.created_at,
    report_md: latestReport ? latestReport.report_md : null,
    board_summary: boardPost ? boardPost.summary : null,
    dev_notes: devNotes,
    messages,
  };
}

// Field by field on purpose: nothing outside this allowlist (no author_id, no created_by,
// no prior admin_prompt from other rows) can reach the response.
export function toDispatchItem(d: DispatchRow, r: RequestRow) {
  return {
    submission_id: d.submission_id,
    target_kind: d.kind,
    admin_prompt: d.admin_prompt,
    linked_refs: Array.isArray(d.linked_refs) ? d.linked_refs.filter((x): x is string => typeof x === "string") : [],
    dispatch_created_at: d.created_at,
    ...buildRequestFields(r),
  };
}

// Legacy unacked ready_for_dev row compatibility (no inlet_dispatches row yet).
export function toItem(r: RequestRow) {
  return {
    submission_id: null,
    target_kind: r.kind === "support" ? "defect" : "enhancement",
    admin_prompt: null,
    linked_refs: [] as string[],
    dispatch_created_at: null,
    ...buildRequestFields(r),
  };
}

type AckSpec =
  | { mode: "dispatch"; submission_id: string }
  | { mode: "legacy"; id: number; ready_at: string };

export async function handleInlet(req: Request, deps: InletDeps): Promise<Response> {
  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
  if (SCRIPT_ROUTES.includes(route)) {
    return handleScriptRoute(req, route, deps.scriptPublicKey, (deps.now ?? (() => new Date()))(), deps);
  }
  if (!deps.token || deps.token.length < 16) {
    console.error("[inlet] INLET_TOKEN unset or too short: failing closed");
    return json({ error: "unavailable" }, 503);
  }
  const presented = bearer(req);
  if (!presented || !(await tokenMatches(presented, deps.token))) {
    unauthorizedCount++;
    console.warn(`[inlet] unauthorized count=${unauthorizedCount}`);
    return new Response(null, { status: 401 });
  }

  const requestsRest = `${deps.supabaseUrl}/rest/v1/enhancement_requests`;
  const dispatchesRest = `${deps.supabaseUrl}/rest/v1/inlet_dispatches`;
  const attachmentsRest = `${deps.supabaseUrl}/rest/v1/request_attachments`;
  const reportsRest = `${deps.supabaseUrl}/rest/v1/ai_reports`;
  const headers = {
    apikey: deps.serviceKey,
    Authorization: `Bearer ${deps.serviceKey}`,
    "Content-Type": "application/json",
  };
  const now = (deps.now ?? (() => new Date()))();
  const last = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";

  if (req.method === "GET" && last === "audio-pending") {
    const attQuery =
      `${attachmentsRest}?select=id,request_id,declared_mime,declared_size,storage_path,created_at,${NOT_SCRIPT_EMBED}` +
      NOT_SCRIPT_EMBED_FILTER +
      `&kind=eq.audio&status=eq.confirmed&transcribed_at=is.null&expunged_at=is.null` +
      `&order=created_at.asc&limit=${MAX_AUDIO_PENDING}`;
    const aRes = await deps.fetchFn(attQuery, { headers });
    if (!aRes.ok) {
      console.error(`[inlet] audio-pending list failed status=${aRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const attRows = (await aRes.json()) as {
      id: number;
      request_id: number;
      declared_mime: string;
      declared_size: number;
      storage_path: string;
      created_at: string;
    }[];

    if (attRows.length === 0) {
      console.log("[inlet] audio-pending items=0");
      return json({ items: [] });
    }

    const reqIds = [...new Set(attRows.map((a) => a.request_id))];
    const reqQuery = `${requestsRest}?id=in.(${reqIds.join(",")})&select=${REQUEST_COLUMNS}${NOT_SCRIPT_FILTER}`;
    const rRes = await deps.fetchFn(reqQuery, { headers });
    if (!rRes.ok) {
      console.error(`[inlet] audio-pending requests failed status=${rRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const reqRows = (await rRes.json()) as RequestRow[];
    const reqMap = new Map<number, RequestRow>();
    for (const r of reqRows) reqMap.set(r.id, r);

    const items: unknown[] = [];
    for (const a of attRows) {
      const r = reqMap.get(a.request_id);
      if (!r || isScript(r)) continue;
      const signUrl = `${deps.supabaseUrl}/storage/v1/object/sign/request-attachments/${a.storage_path}`;
      const sRes = await deps.fetchFn(signUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ expiresIn: AUDIO_SIGNED_URL_TTL_SECONDS }),
      });
      if (!sRes.ok) {
        console.error(`[inlet] audio-pending sign failed attachment_id=${a.id} status=${sRes.status}`);
        continue;
      }
      const signedBody = (await sRes.json()) as { signedURL?: string; signedUrl?: string };
      const rawSigned = signedBody.signedURL ?? signedBody.signedUrl ?? "";
      if (!rawSigned) continue;
      const signedDownloadUrl = rawSigned.startsWith("http")
        ? rawSigned
        : rawSigned.startsWith("/storage/v1/")
        ? `${deps.supabaseUrl}${rawSigned}`
        : `${deps.supabaseUrl}/storage/v1${rawSigned.startsWith("/") ? "" : "/"}${rawSigned}`;

      items.push({
        attachment_id: a.id,
        request_id: a.request_id,
        declared_mime: a.declared_mime,
        declared_size: a.declared_size,
        attachment_created_at: a.created_at,
        signed_download_url: signedDownloadUrl,
        request_kind: r.kind ?? "enhancement",
        title: r.title,
        goal: r.goal,
        where_in_app: r.where_in_app,
        how_it_works: r.how_it_works,
        usage_frequency: r.usage_frequency,
        extra_notes: r.extra_notes,
        voice_note_only: r.voice_note_only ?? false,
        source: r.source ?? "web",
        app_version: r.app_version ?? null,
        device_model: r.device_model ?? null,
        android_sdk: r.android_sdk ?? null,
        created_at: r.created_at,
      });
    }

    console.log(`[inlet] audio-pending items=${items.length}`);
    return json({ items });
  }

  if (req.method === "POST" && last === "audio-result") {
    const body = (await readJson(req, AUDIO_RESULT_MAX_BODY_BYTES)) as {
      request_id?: unknown;
      attachment_id?: unknown;
      audio_classification?: unknown;
      transcript_text?: unknown;
      report_md?: unknown;
      summary_draft?: unknown;
    } | null;
    if (
      !body ||
      !isId(body.request_id) ||
      !isId(body.attachment_id) ||
      typeof body.audio_classification !== "string" ||
      !(AUDIO_CLASSIFICATIONS as readonly string[]).includes(body.audio_classification) ||
      (body.transcript_text !== null &&
        body.transcript_text !== undefined &&
        (typeof body.transcript_text !== "string" || body.transcript_text.length > MAX_REPORT_MD_LEN)) ||
      typeof body.report_md !== "string" ||
      body.report_md.trim().length === 0 ||
      body.report_md.length > MAX_REPORT_MD_LEN ||
      typeof body.summary_draft !== "string" ||
      body.summary_draft.length > MAX_SUMMARY_DRAFT_LEN
    ) {
      return json({ error: "bad request" }, 400);
    }

    const requestId = body.request_id;
    const attachmentId = body.attachment_id;
    const classification = body.audio_classification as AudioClassification;
    const transcriptText = body.transcript_text ?? null;

    const getAttUrl =
      `${attachmentsRest}?id=eq.${attachmentId}&request_id=eq.${requestId}&kind=eq.audio` +
      `&select=id,status,transcribed_at`;
    const gRes = await deps.fetchFn(getAttUrl, { headers });
    if (!gRes.ok) {
      console.error(`[inlet] audio-result fetch failed attachment_id=${attachmentId} status=${gRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const existing = (await gRes.json()) as { id: number; status: string; transcribed_at: string | null }[];
    if (existing.length === 0) {
      return json({ error: "not found" }, 404);
    }
    if (existing[0].status !== "confirmed" || existing[0].transcribed_at !== null) {
      return json({ error: "conflict" }, 409);
    }

    const patchAttUrl =
      `${attachmentsRest}?id=eq.${attachmentId}&request_id=eq.${requestId}&kind=eq.audio` +
      `&status=eq.confirmed&transcribed_at=is.null&select=id`;
    const pRes = await deps.fetchFn(patchAttUrl, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        audio_classification: classification,
        transcript_text: transcriptText,
        transcribed_at: now.toISOString(),
      }),
    });
    if (!pRes.ok) {
      console.error(`[inlet] audio-result patch failed attachment_id=${attachmentId} status=${pRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const patched = (await pRes.json()) as { id: number }[];
    if (patched.length === 0) {
      return json({ error: "conflict" }, 409);
    }

    const repRes = await deps.fetchFn(reportsRest, {
      method: "POST",
      headers,
      body: JSON.stringify({
        request_id: requestId,
        report_md: body.report_md,
        summary_draft: body.summary_draft,
      }),
    });
    if (!repRes.ok) {
      console.error(`[inlet] audio-result report insert failed request_id=${requestId} status=${repRes.status}`);
      return json({ error: "upstream" }, 502);
    }

    const reqRes = await deps.fetchFn(`${requestsRest}?id=eq.${requestId}&status=eq.submitted`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "reported" }),
    });
    if (!reqRes.ok) {
      console.error(`[inlet] audio-result request status patch failed request_id=${requestId} status=${reqRes.status}`);
      return json({ error: "upstream" }, 502);
    }

    console.log(
      `[inlet] audio-result request_id=${requestId} attachment_id=${attachmentId} classification=${classification}`,
    );
    return json({
      ok: true,
      request_id: requestId,
      attachment_id: attachmentId,
      audio_classification: classification,
      status: "reported",
    });
  }

  if (req.method === "GET" && last === "inlet") {
    const dispatchQuery =
      `${dispatchesRest}?select=${DISPATCH_COLUMNS},${NOT_SCRIPT_EMBED}` +
      NOT_SCRIPT_EMBED_FILTER +
      `&status=eq.pending&order=created_at.asc&limit=${MAX_PENDING}`;
    const dRes = await deps.fetchFn(dispatchQuery, { headers });
    if (!dRes.ok) {
      console.error(`[inlet] dispatch list failed status=${dRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const dispatches = (await dRes.json()) as DispatchRow[];

    const items: ReturnType<typeof toDispatchItem | typeof toItem>[] = [];
    const seenDispatchRequestIds = new Set<number>();

    if (dispatches.length > 0) {
      const reqIds = [...new Set(dispatches.map((d) => d.request_id))];
      for (const id of reqIds) seenDispatchRequestIds.add(id);

      const reqQuery =
        `${requestsRest}?id=in.(${reqIds.join(",")})&select=${REQUEST_EMBED_SELECT}${NOT_SCRIPT_FILTER}` +
        `&ai_reports.order=created_at.desc&ai_reports.limit=1` +
        `&dev_notes.order=created_at.asc&request_messages.order=created_at.asc`;
      const rRes = await deps.fetchFn(reqQuery, { headers });
      if (!rRes.ok) {
        console.error(`[inlet] request fetch failed status=${rRes.status}`);
        return json({ error: "upstream" }, 502);
      }
      const reqRows = (await rRes.json()) as RequestRow[];
      const reqMap = new Map<number, RequestRow>();
      for (const row of reqRows) reqMap.set(row.id, row);

      for (const d of dispatches) {
        const reqRow = reqMap.get(d.request_id);
        if (reqRow && !isScript(reqRow)) items.push(toDispatchItem(d, reqRow));
      }
    }

    let legacyScanned = 0;
    if (items.length < MAX_PENDING) {
      const legacyQuery =
        `${requestsRest}?select=${REQUEST_EMBED_SELECT}` +
        `&status=eq.ready_for_dev${NOT_SCRIPT_FILTER}&order=ready_at.asc&limit=${SCAN_LIMIT}` +
        `&ai_reports.order=created_at.desc&ai_reports.limit=1` +
        `&dev_notes.order=created_at.asc&request_messages.order=created_at.asc`;
      const lRes = await deps.fetchFn(legacyQuery, { headers });
      if (!lRes.ok) {
        console.error(`[inlet] list failed status=${lRes.status}`);
        return json({ error: "upstream" }, 502);
      }
      const legacyRows = (await lRes.json()) as RequestRow[];
      legacyScanned = legacyRows.length;
      const pendingLegacy = legacyRows.filter((r) => !isScript(r) && isPending(r) && !seenDispatchRequestIds.has(r.id));

      if (pendingLegacy.length > 0) {
        const candidateIds = [...new Set(pendingLegacy.map((r) => r.id))];
        const existingCheckUrl =
          `${dispatchesRest}?select=request_id&request_id=in.(${candidateIds.join(",")})`;
        const cRes = await deps.fetchFn(existingCheckUrl, { headers });
        if (!cRes.ok) {
          console.error(`[inlet] dispatch check failed status=${cRes.status}`);
          return json({ error: "upstream" }, 502);
        }
        const existingRows = (await cRes.json()) as { request_id: number }[];
        const managedIds = new Set(existingRows.map((e) => e.request_id));
        for (const r of pendingLegacy) {
          if (items.length >= MAX_PENDING) break;
          if (!managedIds.has(r.id)) items.push(toItem(r));
        }
      }
    }

    console.log(`[inlet] list dispatches=${dispatches.length} legacy_scanned=${legacyScanned} returned=${items.length}`);
    return json({ items });
  }

  if (req.method === "POST" && last === "ack") {
    const body = (await readJson(req)) as { items?: unknown } | null;
    if (!body || !Array.isArray(body.items) || body.items.length > MAX_ACK_ITEMS) {
      return json({ error: "bad request" }, 400);
    }
    const valid: AckSpec[] = [];
    for (const it of body.items) {
      if (!it || typeof it !== "object") return json({ error: "bad request" }, 400);
      const o = it as { submission_id?: unknown; id?: unknown; ready_at?: unknown };
      if (o.submission_id !== undefined && o.submission_id !== null) {
        if (!isUuid(o.submission_id)) return json({ error: "bad request" }, 400);
        valid.push({ mode: "dispatch", submission_id: o.submission_id });
      } else {
        if (
          !isId(o.id) ||
          typeof o.ready_at !== "string" ||
          o.ready_at.length > 40 ||
          Number.isNaN(Date.parse(o.ready_at))
        ) {
          return json({ error: "bad request" }, 400);
        }
        valid.push({ mode: "legacy", id: o.id, ready_at: o.ready_at });
      }
    }

    let acked = 0;
    for (const it of valid) {
      if (it.mode === "dispatch") {
        const url =
          `${dispatchesRest}?submission_id=eq.${encodeURIComponent(it.submission_id)}` +
          `&status=eq.pending&select=submission_id`;
        const res = await deps.fetchFn(url, {
          method: "PATCH",
          headers: { ...headers, Prefer: "return=representation" },
          body: JSON.stringify({ status: "acked", acked_at: now.toISOString() }),
        });
        if (!res.ok) {
          console.error(`[inlet] ack failed status=${res.status}`);
          return json({ error: "upstream" }, 502);
        }
        acked += ((await res.json()) as unknown[]).length;
      } else {
        // Legacy compatibility: only where ready_at still matches.
        const url =
          `${requestsRest}?id=eq.${it.id}&status=eq.ready_for_dev` +
          `&ready_at=eq.${encodeURIComponent(it.ready_at)}&select=id`;
        const res = await deps.fetchFn(url, {
          method: "PATCH",
          headers: { ...headers, Prefer: "return=representation" },
          body: JSON.stringify({ inlet_acked_at: now.toISOString() }),
        });
        if (!res.ok) {
          console.error(`[inlet] ack failed status=${res.status}`);
          return json({ error: "upstream" }, 502);
        }
        acked += ((await res.json()) as unknown[]).length;
      }
    }
    console.log(`[inlet] ack requested=${valid.length} acked=${acked}`);
    return json({ acked });
  }

  if (req.method === "POST" && last === "link") {
    const body = (await readJson(req)) as { submission_id?: unknown; ref?: unknown } | null;
    if (!body || !isUuid(body.submission_id) || !isValidLinkRef(body.ref)) {
      return json({ error: "bad request" }, 400);
    }
    const submissionId = body.submission_id;
    const ref = body.ref;

    const getUrl =
      `${dispatchesRest}?submission_id=eq.${encodeURIComponent(submissionId)}` +
      `&select=submission_id,status,linked_refs`;
    const getRes = await deps.fetchFn(getUrl, { headers });
    if (!getRes.ok) {
      console.error(`[inlet] link fetch failed submission_id=${submissionId} status=${getRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const rows = (await getRes.json()) as {
      submission_id: string;
      status: string;
      linked_refs?: string[] | null;
    }[];
    if (rows.length === 0) {
      console.log(`[inlet] link not_found submission_id=${submissionId}`);
      return json({ error: "not found" }, 404);
    }

    const current = Array.isArray(rows[0].linked_refs)
      ? rows[0].linked_refs.filter((x): x is string => typeof x === "string")
      : [];
    const alreadyPresent = current.includes(ref);
    if (!alreadyPresent && current.length >= MAX_LINKED_REFS) {
      return json({ error: "bad request" }, 400);
    }
    const nextRefs = alreadyPresent ? current : [...current, ref];

    const patchUrl =
      `${dispatchesRest}?submission_id=eq.${encodeURIComponent(submissionId)}` +
      `&select=submission_id,status,linked_refs`;
    const patchRes = await deps.fetchFn(patchUrl, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ linked_refs: nextRefs, status: "ingested" }),
    });
    if (!patchRes.ok) {
      console.error(`[inlet] link patch failed submission_id=${submissionId} status=${patchRes.status}`);
      return json({ error: "upstream" }, 502);
    }
    const updatedRows = (await patchRes.json()) as {
      submission_id: string;
      status: string;
      linked_refs: string[];
    }[];
    if (updatedRows.length === 0) {
      return json({ error: "not found" }, 404);
    }
    console.log(
      `[inlet] link submission_id=${submissionId} status=${updatedRows[0].status} refs=${updatedRows[0].linked_refs.length}`,
    );
    return json({
      submission_id: updatedRows[0].submission_id,
      status: updatedRows[0].status,
      linked_refs: updatedRows[0].linked_refs,
    });
  }

  if (req.method === "POST" && last === "done") {
    const body = (await readJson(req)) as { submission_id?: unknown; status?: unknown } | null;
    if (!body || !isUuid(body.submission_id)) return json({ error: "bad request" }, 400);
    const nextStatus = body.status === undefined ? "ingested" : body.status;
    if (nextStatus !== "ingested" && nextStatus !== "failed") {
      return json({ error: "bad request" }, 400);
    }
    const url =
      `${dispatchesRest}?submission_id=eq.${encodeURIComponent(body.submission_id)}` +
      `&select=submission_id,status`;
    const res = await deps.fetchFn(url, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      console.error(`[inlet] done failed submission_id=${body.submission_id} status=${res.status}`);
      return json({ error: "upstream" }, 502);
    }
    const updated = ((await res.json()) as unknown[]).length;
    console.log(`[inlet] done submission_id=${body.submission_id} status=${nextStatus} updated=${updated}`);
    return json({ updated });
  }

  return json({ error: "not found" }, 404);
}
