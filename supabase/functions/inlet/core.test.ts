import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DISPATCH_COLUMNS,
  handleInlet,
  isPending,
  isValidLinkRef,
  MAX_LINKED_REFS,
  REQUEST_COLUMNS,
  tokenMatches,
} from "./core.ts";

const TOKEN = "t".repeat(64);
const BASE = "https://proj.supabase.co/functions/v1/inlet";
const SUB_1 = "11111111-1111-4111-8111-111111111111";
const SUB_2 = "22222222-2222-4222-8222-222222222222";

interface Call {
  url: string;
  method: string;
  body: string | undefined;
}

function mkDeps(
  responses: unknown[],
  opts: { token?: string | undefined; status?: number | number[] } = {},
) {
  const calls: Call[] = [];
  let i = 0;
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const idx = i++;
    calls.push({
      url: String(url),
      method: init?.method ?? "GET",
      body: init?.body as string | undefined,
    });
    const body = responses[Math.min(idx, responses.length - 1)];
    const status = Array.isArray(opts.status)
      ? opts.status[Math.min(idx, opts.status.length - 1)]
      : (opts.status ?? 200);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;

  const deps = {
    token: "token" in opts ? opts.token : TOKEN,
    supabaseUrl: "https://proj.supabase.co",
    serviceKey: "svc",
    fetchFn,
    now: () => new Date("2026-12-01T10:00:00Z"),
  };
  return { deps, calls };
}

const auth = (t = TOKEN) => ({ Authorization: `Bearer ${t}` });
const req = (
  path: string,
  method: string,
  headers: Record<string, string> = auth(),
  body?: unknown,
) =>
  new Request(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const REQUEST_ROW = {
  id: 12,
  kind: "support",
  title: "Dark mode",
  goal: "Fix dark contrast",
  where_in_app: "Rehearse screen",
  how_it_works: "Adjust palette",
  usage_frequency: "daily",
  extra_notes: "n",
  status: "ready_for_dev",
  source: "app",
  app_version: "4.8.2",
  device_model: "Pixel 10",
  android_sdk: 36,
  ready_at: "2026-11-17T09:00:00+00:00",
  created_at: "2026-11-16T09:00:00+00:00",
  inlet_acked_at: null,
  // never selected, but prove they cannot reach the response even if the database returned them
  author_id: "uuid-secret",
  email: "member@example.com",
  profiles: { display_name: "Jo" },
  ai_reports: [
    { report_md: "old", created_at: "2026-11-16T10:00:00+00:00" },
    { report_md: "NEW", created_at: "2026-11-17T08:00:00+00:00" },
  ],
  board_posts: { summary: "Public board summary", published_at: "2026-11-16T12:00:00+00:00" },
  dev_notes: [{ body: "Private dev note", created_at: "2026-11-17T08:30:00+00:00" }],
  request_messages: [
    {
      author_kind: "user",
      author_id: "uuid-secret",
      body: "Follow-up detail",
      created_at: "2026-11-17T08:45:00+00:00",
    },
  ],
};

const DISPATCH_ROW_1 = {
  submission_id: SUB_1,
  request_id: 12,
  kind: "defect" as const,
  admin_prompt: "FIRST_PRIVATE_PROMPT_ONLY_FOR_SUB_1",
  status: "pending",
  linked_refs: [],
  created_by: "admin-uuid-secret",
  created_at: "2026-12-01T09:00:00+00:00",
};

const DISPATCH_ROW_2 = {
  submission_id: SUB_2,
  request_id: 12,
  kind: "enhancement" as const,
  admin_prompt: "SECOND_PRIVATE_PROMPT_ONLY_FOR_SUB_2",
  status: "pending",
  linked_refs: ["DEF571"],
  created_by: "admin-uuid-secret",
  created_at: "2026-12-01T09:05:00+00:00",
};

test("fails closed 503 when INLET_TOKEN unset or short", async () => {
  for (const token of [undefined, "", "short"]) {
    const { deps, calls } = mkDeps([[]], { token });
    const r = await handleInlet(req("", "GET"), deps);
    assert.equal(r.status, 503);
    assert.equal(calls.length, 0);
  }
});

test("401 with empty body for missing, wrong, and non-bearer auth; no database call", async () => {
  for (const h of [{}, auth("x".repeat(64)), auth(TOKEN + "x"), { Authorization: TOKEN }]) {
    const { deps, calls } = mkDeps([[]]);
    const r = await handleInlet(req("", "GET", h as Record<string, string>), deps);
    assert.equal(r.status, 401);
    assert.equal(await r.text(), "");
    assert.equal(calls.length, 0);
  }
});

test("tokenMatches accepts equal and rejects different or prefix", async () => {
  assert.equal(await tokenMatches("abc", "abc"), true);
  assert.equal(await tokenMatches("abc", "abd"), false);
  assert.equal(await tokenMatches("ab", "abc"), false);
});

test("GET uses explicit column lists, never select *, never requests author identity or created_by", async () => {
  const { deps, calls } = mkDeps([[DISPATCH_ROW_1], [REQUEST_ROW], []]);
  await handleInlet(req("", "GET"), deps);

  const dispatchUrl = decodeURIComponent(calls[0].url);
  assert.ok(dispatchUrl.includes(`select=${DISPATCH_COLUMNS}`));
  assert.ok(dispatchUrl.includes("status=eq.pending"));
  assert.ok(!dispatchUrl.includes("created_by"));
  assert.ok(!dispatchUrl.includes("payload_snapshot"));
  assert.ok(!/select=\*|select=[^&]*\*/.test(dispatchUrl));

  const reqUrl = decodeURIComponent(calls[1].url);
  assert.ok(reqUrl.includes(`select=${REQUEST_COLUMNS}`));
  assert.ok(!/select=\*|select=[^&]*\*/.test(reqUrl));
  for (const bad of ["author_id", "email", "profiles", "votes", "comments"]) {
    assert.ok(!reqUrl.includes(bad), `requested ${bad}`);
  }
});

test("GET 1-to-many dispatches isolate each admin_prompt and exclude author identity", async () => {
  const { deps } = mkDeps([[DISPATCH_ROW_1, DISPATCH_ROW_2], [REQUEST_ROW], []]);
  const r = await handleInlet(req("", "GET"), deps);
  assert.equal(r.status, 200);
  const text = await r.text();
  for (const leak of [
    "author_id",
    "uuid-secret",
    "admin-uuid-secret",
    "member@example.com",
    "display_name",
    "profiles",
    "inlet_acked_at",
    "created_by",
  ]) {
    assert.ok(!text.includes(leak), `leaked ${leak}`);
  }

  const { items } = JSON.parse(text);
  assert.equal(items.length, 2);

  assert.equal(items[0].submission_id, SUB_1);
  assert.equal(items[0].target_kind, "defect");
  assert.equal(items[0].admin_prompt, "FIRST_PRIVATE_PROMPT_ONLY_FOR_SUB_1");
  assert.ok(!JSON.stringify(items[0]).includes("SECOND_PRIVATE_PROMPT_ONLY_FOR_SUB_2"));

  assert.equal(items[1].submission_id, SUB_2);
  assert.equal(items[1].target_kind, "enhancement");
  assert.equal(items[1].admin_prompt, "SECOND_PRIVATE_PROMPT_ONLY_FOR_SUB_2");
  assert.ok(!JSON.stringify(items[1]).includes("FIRST_PRIVATE_PROMPT_ONLY_FOR_SUB_1"));

  assert.equal(items[0].report_md, "NEW");
  assert.equal(items[0].board_summary, "Public board summary");
  assert.deepEqual(items[0].dev_notes, [
    { body: "Private dev note", created_at: "2026-11-17T08:30:00+00:00" },
  ]);
  assert.deepEqual(items[0].messages, [
    { author_kind: "user", body: "Follow-up detail", created_at: "2026-11-17T08:45:00+00:00" },
  ]);
});

test("GET preserves backwards compatibility with legacy unacked ready_for_dev rows without duplicating dispatched requests", async () => {
  const legacyRow = { ...REQUEST_ROW, id: 99, ready_at: "2026-11-17T09:00:00+00:00", inlet_acked_at: null };
  const ackedLegacy = { ...REQUEST_ROW, id: 100, inlet_acked_at: "2026-11-17T09:30:00+00:00" };
  const alreadyDispatchedRow = { ...REQUEST_ROW, id: 55, ready_at: "2026-11-17T09:00:00+00:00", inlet_acked_at: null };
  // Call 0: pending dispatches -> empty
  // Call 1: legacy ready_for_dev scan -> [legacyRow, ackedLegacy, alreadyDispatchedRow]
  // Call 2: check inlet_dispatches for candidate ids (99, 55) -> [{ request_id: 55 }]
  const { deps, calls } = mkDeps([
    [],
    [legacyRow, ackedLegacy, alreadyDispatchedRow],
    [{ request_id: 55 }],
  ]);

  const r = await handleInlet(req("", "GET"), deps);
  assert.equal(r.status, 200);
  const { items } = await r.json();
  assert.equal(items.length, 1);
  assert.equal(items[0].submission_id, null);
  assert.equal(items[0].request_id, 99);
  assert.equal(items[0].admin_prompt, null);
  assert.equal(isPending(ackedLegacy), false);
  assert.ok(calls[2].url.includes("request_id=in.(99,55)"));
});

test("GET caps total returned items at 20", async () => {
  const many = Array.from({ length: 30 }, (_, n) => ({ ...REQUEST_ROW, id: 200 + n }));
  const { deps } = mkDeps([[], many, []]);
  const { items } = await (await handleInlet(req("", "GET"), deps)).json();
  assert.equal(items.length, 20);
});

test("POST /ack supports submission_id and legacy id+ready_at; idempotent", async () => {
  const { deps, calls } = mkDeps([[{ submission_id: SUB_1 }], [{ id: 12 }], []]);
  const body = {
    items: [
      { submission_id: SUB_1 },
      { id: 12, ready_at: "2026-11-17T09:00:00+00:00" },
      { submission_id: SUB_2 },
    ],
  };
  const r = await handleInlet(req("/ack", "POST", auth(), body), deps);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { acked: 2 });

  assert.equal(calls[0].method, "PATCH");
  assert.ok(calls[0].url.includes(`/inlet_dispatches?submission_id=eq.${SUB_1}&status=eq.pending`));
  assert.deepEqual(JSON.parse(calls[0].body!), {
    status: "acked",
    acked_at: "2026-12-01T10:00:00.000Z",
  });

  assert.equal(calls[1].method, "PATCH");
  assert.ok(calls[1].url.includes("/enhancement_requests?id=eq.12&status=eq.ready_for_dev"));
  assert.deepEqual(JSON.parse(calls[1].body!), {
    inlet_acked_at: "2026-12-01T10:00:00.000Z",
  });
});

test("POST /ack rejects bad bodies without touching database", async () => {
  for (const b of [
    {},
    { items: "x" },
    { items: [{ submission_id: "not-a-uuid" }] },
    { items: [{ id: "12", ready_at: "2026-11-17T09:00:00Z" }] },
    { items: [{ id: 1, ready_at: "nope" }] },
    { items: Array.from({ length: 51 }, () => ({ submission_id: SUB_1 })) },
  ]) {
    const { deps, calls } = mkDeps([[]]);
    const r = await handleInlet(req("/ack", "POST", auth(), b), deps);
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
  }
});

test("POST /link validates ref regex, deduplicates, appends, sets ingested without changing enhancement_requests.status", async () => {
  const { deps, calls } = mkDeps([
    [{ submission_id: SUB_1, status: "acked", linked_refs: ["DEF571"] }],
    [{ submission_id: SUB_1, status: "ingested", linked_refs: ["DEF571", "WIP #272"] }],
  ]);

  const r = await handleInlet(
    req("/link", "POST", auth(), { submission_id: SUB_1, ref: "WIP #272" }),
    deps,
  );
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), {
    submission_id: SUB_1,
    status: "ingested",
    linked_refs: ["DEF571", "WIP #272"],
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[1].method, "PATCH");
  assert.ok(calls[1].url.includes("/inlet_dispatches?"));
  assert.ok(!calls[1].url.includes("enhancement_requests"));
  assert.deepEqual(JSON.parse(calls[1].body!), {
    linked_refs: ["DEF571", "WIP #272"],
    status: "ingested",
  });

  // Duplicate ref stays idempotent
  const dup = mkDeps([
    [{ submission_id: SUB_1, status: "ingested", linked_refs: ["DEF571"] }],
    [{ submission_id: SUB_1, status: "ingested", linked_refs: ["DEF571"] }],
  ]);
  const dupRes = await handleInlet(
    req("/link", "POST", auth(), { submission_id: SUB_1, ref: "DEF571" }),
    dup.deps,
  );
  assert.equal(dupRes.status, 200);
  assert.deepEqual(JSON.parse(dup.calls[1].body!).linked_refs, ["DEF571"]);
});

test("POST /link returns 404 when submission_id missing and 400 when ref list exceeds max", async () => {
  const missing = mkDeps([[]]);
  const r404 = await handleInlet(
    req("/link", "POST", auth(), { submission_id: SUB_1, ref: "DEF12" }),
    missing.deps,
  );
  assert.equal(r404.status, 404);
  assert.equal(missing.calls.length, 1);

  const fullRefs = Array.from({ length: MAX_LINKED_REFS }, (_, i) => `DEF${i + 1}`);
  const full = mkDeps([[{ submission_id: SUB_1, status: "ingested", linked_refs: fullRefs }]]);
  const r400 = await handleInlet(
    req("/link", "POST", auth(), { submission_id: SUB_1, ref: "WIP #999" }),
    full.deps,
  );
  assert.equal(r400.status, 400);
  assert.equal(full.calls.length, 1);
});

test("POST /link rejects malformed refs and bad UUIDs with 400 without DB calls", async () => {
  const badRefs = [
    "",
    "def123",
    "DEF",
    "DEF1234567",
    "WIP#272",
    "WIP #",
    "WIP #1234567",
    "DEF12\n",
    " DEF12",
    "https://evil.example/DEF12",
    "<script>alert(1)</script>",
    "../DEF12",
    "DEF12; DROP TABLE",
    "X".repeat(33),
  ];
  for (const ref of badRefs) {
    assert.equal(isValidLinkRef(ref), false, `expected invalid: ${JSON.stringify(ref)}`);
    const { deps, calls } = mkDeps([[]]);
    const r = await handleInlet(
      req("/link", "POST", auth(), { submission_id: SUB_1, ref }),
      deps,
    );
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
  }

  for (const submission_id of ["12", "", "not-a-uuid", null]) {
    const { deps, calls } = mkDeps([[]]);
    const r = await handleInlet(
      req("/link", "POST", auth(), { submission_id, ref: "DEF12" }),
      deps,
    );
    assert.equal(r.status, 400);
    assert.equal(calls.length, 0);
  }
});

test("POST /done transitions inlet_dispatches status without touching enhancement_requests", async () => {
  const { deps, calls } = mkDeps([[{ submission_id: SUB_1, status: "failed" }]]);
  const r = await handleInlet(
    req("/done", "POST", auth(), { submission_id: SUB_1, status: "failed" }),
    deps,
  );
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { updated: 1 });
  assert.ok(calls[0].url.includes(`/inlet_dispatches?submission_id=eq.${SUB_1}`));
  assert.ok(!calls[0].url.includes("enhancement_requests"));
  assert.deepEqual(JSON.parse(calls[0].body!), { status: "failed" });

  const bad = mkDeps([[]]);
  assert.equal(
    (await handleInlet(req("/done", "POST", auth(), { submission_id: SUB_1, status: "implemented" }), bad.deps)).status,
    400,
  );
  assert.equal((await handleInlet(req("/done", "POST", auth(), { id: 12 }), bad.deps)).status, 400);
  assert.equal(bad.calls.length, 0);
});

test("wrong method or route is 404 after auth; upstream failure is 502", async () => {
  const { deps } = mkDeps([[]]);
  assert.equal((await handleInlet(req("/ack", "GET"), deps)).status, 404);
  assert.equal((await handleInlet(req("/link", "GET"), deps)).status, 404);
  assert.equal((await handleInlet(req("", "DELETE"), deps)).status, 404);

  const down = mkDeps([{}], { status: 500 });
  assert.equal((await handleInlet(req("", "GET"), down.deps)).status, 502);
});

test("logs never contain admin prompts, request text, or the token", async () => {
  const lines: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a: unknown[]) => {
    lines.push(a.join(" "));
  };
  try {
    const { deps } = mkDeps([[DISPATCH_ROW_1], [REQUEST_ROW], []]);
    await handleInlet(req("", "GET"), deps);
    await handleInlet(req("", "GET", auth("y".repeat(64))), deps);
  } finally {
    Object.assign(console, orig);
  }
  const all = lines.join("\n");
  assert.ok(lines.length >= 2);
  assert.ok(!all.includes(TOKEN));
  assert.ok(!all.includes("y".repeat(64)));
  assert.ok(!all.includes("Dark mode"));
  assert.ok(!all.includes("FIRST_PRIVATE_PROMPT_ONLY_FOR_SUB_1"));
});

test("GET /audio-pending returns confirmed untranscribed audio with <=300s signed URL and no PII or log leaks", async () => {
  const attRow = {
    id: 77,
    request_id: 12,
    declared_mime: "audio/webm",
    declared_size: 4096,
    storage_path: "request/12/11111111-1111-4111-8111-111111111111.webm",
    created_at: "2026-12-16T09:00:00Z",
  };
  const { deps, calls } = mkDeps([
    [attRow],
    [{ ...REQUEST_ROW, voice_note_only: true }],
    { signedURL: "/object/sign/request-attachments/request/12/x.webm?token=SECRET_SIGNED_TOK" },
  ]);
  const lines: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a: unknown[]) => lines.push(a.join(" "));
  let r: Response;
  try {
    r = await handleInlet(req("/audio-pending", "GET"), deps);
  } finally {
    Object.assign(console, orig);
  }
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].attachment_id, 77);
  assert.equal(body.items[0].voice_note_only, true);
  assert.ok(calls[1].url.includes("voice_note_only"));
  assert.equal(
    body.items[0].signed_download_url,
    "https://proj.supabase.co/storage/v1/object/sign/request-attachments/request/12/x.webm?token=SECRET_SIGNED_TOK",
  );
  assert.equal("author_id" in body.items[0], false);
  assert.equal("email" in body.items[0], false);
  assert.ok(calls[0].url.includes("kind=eq.audio&status=eq.confirmed&transcribed_at=is.null&expunged_at=is.null"));
  assert.ok(calls[0].url.includes("limit=10"));
  assert.equal(calls[2].method, "POST");
  assert.ok(calls[2].url.includes("/storage/v1/object/sign/request-attachments/"));
  assert.equal(JSON.parse(calls[2].body!).expiresIn, 300);
  const logs = lines.join("\n");
  assert.ok(!logs.includes("SECRET_SIGNED_TOK"));
  assert.ok(!logs.includes(TOKEN));
});

test("POST /audio-result accepts up to 64KB, updates attachment + ai_reports + enhancement_requests, keeps 8KB cap on /ack", async () => {
  const bigReport = "x".repeat(16_000);
  const { deps, calls } = mkDeps([
    [{ id: 77, status: "confirmed", transcribed_at: null }],
    [{ id: 77 }],
    {},
    {},
  ]);
  const lines: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a: unknown[]) => lines.push(a.join(" "));
  let r: Response;
  try {
    r = await handleInlet(
      req("/audio-result", "POST", auth(), {
        request_id: 12,
        attachment_id: 77,
        audio_classification: "voice",
        transcript_text: "SECRET_TRANSCRIPT_TEXT",
        report_md: bigReport,
        summary_draft: "Short summary",
      }),
      deps,
    );
  } finally {
    Object.assign(console, orig);
  }
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), {
    ok: true,
    request_id: 12,
    attachment_id: 77,
    audio_classification: "voice",
    status: "reported",
  });
  assert.ok(calls[1].url.includes("status=eq.confirmed&transcribed_at=is.null"));
  assert.equal(calls[2].method, "POST");
  assert.ok(calls[2].url.endsWith("/ai_reports"));
  assert.equal(calls[3].method, "PATCH");
  assert.ok(calls[3].url.includes("/enhancement_requests?id=eq.12&status=eq.submitted"));
  assert.deepEqual(JSON.parse(calls[3].body!), { status: "reported" });
  assert.ok(!lines.join("\n").includes("SECRET_TRANSCRIPT_TEXT"));

  // /ack still enforces 8KB cap
  const ackTooBig = await handleInlet(
    req("/ack", "POST", auth(), { items: [{ submission_id: SUB_1 }], pad: "a".repeat(9000) }),
    deps,
  );
  assert.equal(ackTooBig.status, 400);
});

test("POST /audio-result returns 404 when missing and 409 when expunged or already transcribed", async () => {
  const missing = mkDeps([[]]);
  const r404 = await handleInlet(
    req("/audio-result", "POST", auth(), {
      request_id: 12, attachment_id: 77, audio_classification: "non_voice",
      transcript_text: null, report_md: "Non-voice audio", summary_draft: "Non-voice",
    }),
    missing.deps,
  );
  assert.equal(r404.status, 404);

  const expunged = mkDeps([[{ id: 77, status: "expunged", transcribed_at: null }]]);
  const r409 = await handleInlet(
    req("/audio-result", "POST", auth(), {
      request_id: 12, attachment_id: 77, audio_classification: "voice",
      transcript_text: "hi", report_md: "Report", summary_draft: "Summary",
    }),
    expunged.deps,
  );
  assert.equal(r409.status, 409);
  assert.equal(expunged.calls.length, 1);

  const badReport = mkDeps([[]]);
  const r400 = await handleInlet(
    req("/audio-result", "POST", auth(), {
      request_id: 12, attachment_id: 77, audio_classification: "voice",
      transcript_text: "hi", report_md: "x".repeat(32_769), summary_draft: "Summary",
    }),
    badReport.deps,
  );
  assert.equal(r400.status, 400);
  assert.equal(badReport.calls.length, 0);
});
