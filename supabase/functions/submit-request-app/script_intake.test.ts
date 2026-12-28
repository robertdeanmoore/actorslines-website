// Synthetic data only: the "pictures" are a hand-built JPEG header, the text is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  confirmScript, listScript, submitScript, uploadUrlsScript, withdrawScript,
  type Deps, type ScriptStore, type ScriptUser, type StoredFile, type StoredReport,
} from "./script_intake.ts";
import { inspectJpeg, validateBundle, validateScriptSubmit, WAITING_CAP_BYTES } from "./script_policy.ts";
import { validateSubmit } from "./policy.ts";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const ALICE: ScriptUser = { id: "alice", email: "alice@example.invalid", name: "Alice" };
const BOB: ScriptUser = { id: "bob", email: "bob@example.invalid" };

function jpeg(width: number, height: number, exif = false): Uint8Array {
  const app1 = exif ? [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00] : [];
  return new Uint8Array([0xff, 0xd8, ...app1, 0xff, 0xc0, 0x00, 0x0b, 0x08, height >> 8, height & 255, width >> 8, width & 255,
    0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
}

const body = (pageNos = [3], extra: Record<string, unknown> = {}) => ({
  action: "submit", kind: "script", contract_version: 1,
  client_report_id: "123e4567-e89b-42d3-a456-426614174000",
  subject: "The Made Up Play", edition: "Test edition", description: "Speaker names read as speech.",
  consent_version: "script-report-1", consent_use: true, consent_share: true, consent_at: "2027-01-10T11:00:00Z",
  app_version: "4.12.0", device_model: "Test phone", android_sdk: 36,
  pages: pageNos.map((n) => ({ page_no: n, printed_page: String(n), page_checks: { lines_read: 20, problems: ["speaker_names"] } })),
  files: [
    ...pageNos.flatMap((n) => [
      { role: "page", page_no: n, mime: "image/jpeg", size: 1000 },
      { role: "preview", page_no: n, mime: "image/jpeg", size: 100 },
    ]),
    { role: "bundle", mime: "application/json", size: 5000 },
  ],
  ...extra,
});

const box = { l: 0, t: 0, r: 10, b: 10 };
const line = (pageIndex: number, text = "Hello there") => ({
  kind: "DIALOGUE", text, speaker: "ANNA", confidence: 1, pageIndex, spans: [{ pageIndex, box }],
  stageDirectionType: 0, stageDirectionCharacters: [],
});
const bundle = (extra: Record<string, unknown> = {}) => ({
  contract_version: 1, app_version: "4.12.0", parser_version: "4.12.0", device_model: "Test phone", android_sdk: 36,
  flow: "whole_play", source_kind: "CAMERA", force_book: false, use_ai_refiner: false, ai_applied: false,
  cast: ["ANNA", "BEN"], starting_speaker: null,
  profile: { stored: null, used: { nameCaseAllCaps: true, cueSeparator: ".", dialogueLeftFrac: 0.1, runningHeaderText: "Made Up Play", speakerAliases: { "ANNR": "ANNA" } } },
  pages: [{ page_no: 3, source_sheet: 2, was_two_up: false, split_confident: true, rotation_degrees: null,
    ocr: { width: 800, height: 1200, detectedHighlight: null, blocks: [{ text: "MADE UP PLAY ANNR. Hello there", box, lines: [
      { text: "ANNR. Hello there", box, italic: false, words: [{ text: "Hello", box, italic: false }] }] }] } }],
  plain_parse: { lines: [line(3)], detectedCharacters: ["ANNA"], unknownWords: [], suggestedAct: null, suggestedScene: null },
  final_parse: null,
  ...extra,
});

type FakeReport = StoredReport & { client: string; description: string };
function fake(opts: { open?: boolean; waiting?: number; mine?: number; limit?: boolean } = {}) {
  const reads: string[] = [];
  const reports: FakeReport[] = [];
  const files: (StoredFile & { request_id: number })[] = [];
  const pages = new Map<number, number[]>();
  const objects = new Map<string, Uint8Array>();
  const mails: { to: string; subject: string; text: string; audience: string }[] = [];
  const buckets = new Map<string, number>();
  const thread: string[] = [];
  let nextId = 100;
  let uuid = 0;
  const store: ScriptStore = {
    listOwn: async (u) => reports.filter((r) => r.author_id === u).map((r) => ({
      request_id: r.request_id, client_report_id: r.client, title: r.title, received_at: "2027-01-10T12:00:00Z",
      state: r.state, released_version: null,
    })),
    intakeOpen: async () => opts.open ?? true,
    waitingLoad: async () => ({ totalBytes: opts.waiting ?? 0, userBytes: opts.mine ?? 0 }),
    objectSizes: async (id) => new Map(files.filter((f) => f.request_id === id && objects.has(f.storage_path))
      .map((f) => [f.storage_path, objects.get(f.storage_path)!.length])),
    rateLimit: async (b, max) => { const n = (buckets.get(b) ?? 0) + 1; buckets.set(b, n); return n <= max; },
    findByClientId: async (u, c) => reports.find((r) => r.author_id === u && r.client === c) ?? null,
    findReport: async (id) => reports.find((r) => r.request_id === id) ?? null,
    create: async (u, rep, _s, pathFor) => {
      if (opts.limit) return "limit";
      const id = nextId++;
      reports.push({ request_id: id, author_id: u, state: "uploading", title: rep.title, page_count: rep.pages.length,
        email_received: "none", client: rep.clientReportId, description: rep.description });
      pages.set(id, rep.pages.map((p) => p.pageNo));
      for (const f of rep.files) {
        files.push({ request_id: id, id: files.length + 1, role: f.role, page_no: f.pageNo, mime: f.mime,
          declared_size: f.size, storage_path: pathFor(id, f.role), status: "pending" });
      }
      return id;
    },
    files: async (id) => files.filter((f) => f.request_id === id),
    pageNumbers: async (id) => pages.get(id) ?? [],
    signedUpload: async (path) => ({ signedUrl: `https://up.invalid/${path}`, token: "t" }),
    download: async (path) => { reads.push(path); return objects.get(path) ?? null; },
    removeObject: async (path) => { objects.delete(path); return true; },
    markConfirmed: async (fid, sha256) => {
      assert.match(sha256, /^[0-9a-f]{64}$/);
      Object.assign(files.find((f) => f.id === fid)!, { status: "confirmed", sha256 });
    },
    markReceived: async (id) => {
      const r = reports.find((x) => x.request_id === id)!;
      if (r.state !== "uploading") return false;
      r.state = "received";
      return true;
    },
    setReceivedEmail: async (id, s) => { reports.find((x) => x.request_id === id)!.email_received = s; },
    addSystemMessage: async (_id, text) => { thread.push(text); return true; },
    withdraw: async (id) => {
      const r = reports.find((x) => x.request_id === id)!;
      r.state = "withdrawn";
      r.description = "Withdrawn by the member.";
      return true;
    },
    deleteFiles: async (id) => {
      for (let i = files.length - 1; i >= 0; i--) {
        if (files[i].request_id === id) { objects.delete(files[i].storage_path); files.splice(i, 1); }
      }
      return true;
    },
  };
  const deps: Deps = {
    store, adminEmail: "admin@example.invalid", now: () => NOW,
    mail: async (to, subject, text, audience) => { mails.push({ to, subject, text, audience }); return true; },
    uuid: () => `00000000-0000-4000-8000-${String(++uuid).padStart(12, "0")}`,
  };
  const upload = (id: number, b: unknown = bundle(), page = jpeg(800, 1200)) => {
    for (const f of files.filter((x) => x.request_id === id)) {
      objects.set(f.storage_path, f.role === "bundle" ? new TextEncoder().encode(JSON.stringify(b))
        : f.role === "page" ? page : jpeg(400, 600));
    }
  };
  return { deps, reports, files, objects, mails, thread, reads, upload };
}

test("limits: pages, sizes, types, versions, consent and chips are checked on the server", () => {
  const bad = (b: unknown) => assert.equal(validateScriptSubmit(b, NOW).ok, false, JSON.stringify(b).slice(0, 200));
  assert.equal(validateScriptSubmit(body(), NOW).ok, true);
  assert.equal(validateScriptSubmit(body([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), NOW).ok, true);
  assert.equal(validateScriptSubmit(body([3], { subject: "It" }), NOW).ok, true);
  bad(body([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
  bad(body([]));
  bad(body([3, 3]));
  bad(body([3], { contract_version: 2 }));
  bad(body([3], { consent_use: false }));
  bad(body([3], { consent_share: undefined }));
  bad(body([3], { consent_version: "script-report-0" }));
  bad(body([3], { consent_at: undefined }));
  bad(body([3], { voice_note_only: true }));
  bad(body([3], { description: "short" }));
  bad(body([3], { pages: [{ page_no: 3, page_checks: { problems: ["rude"] } }] }));
  bad(body([3], { pages: [{ page_no: 3, page_checks: { note: "free text" } }] }));
  const withFile = (i: number, patch: Record<string, unknown>) => {
    const b = body();
    b.files[i] = { ...b.files[i], ...patch } as never;
    return b;
  };
  bad(withFile(0, { size: 5 * 1024 * 1024 + 1 }));
  bad(withFile(1, { size: 200 * 1024 + 1 }));
  bad(withFile(2, { size: 2 * 1024 * 1024 + 1 }));
  bad(withFile(0, { mime: "image/png" }));
  bad(withFile(0, { page_no: 9 }));
  bad(withFile(1, { role: "page" }));
  const six = body([1, 2, 3, 4, 5, 6]);
  for (const f of six.files) if (f.role === "page") f.size = 5 * 1024 * 1024;
  bad(six);
  assert.equal(validateSubmit(body()).ok, false, "the support and enhancement path still refuses the kind");
});

test("bundle: unknown fields and text from unchosen pages are refused", () => {
  assert.equal(validateBundle(bundle(), [3]).ok, true);
  const bad = (b: unknown, pages = [3]) => assert.equal(validateBundle(b, pages).ok, false, JSON.stringify(b).slice(0, 120));
  bad(bundle({ keep_for_testing: true }));
  bad(bundle({ cast: [{ characterName: "ANNA", actorName: "A Person" }] }));
  bad(bundle({ profile: { stored: { examples: [] }, used: null } }));
  bad(bundle({ profile: { stored: null, used: { examples: [{ text: "from page 9" }] } } }));
  bad(bundle({ profile: { stored: null, used: { runningHeaderText: "A header only on page nine" } } }));
  bad(bundle({ profile: { stored: null, used: { speakerAliases: { ZORRO: "ANNA" } } } }));
  bad(bundle({ profile: { stored: null, used: { speakerAliases: { ANNR: "a line of text from elsewhere" } } } }));
  bad(bundle({ plain_parse: { lines: [line(3), line(9)] } }));
  bad(bundle({ final_parse: { lines: [{ ...line(3), spans: [{ pageIndex: 4, box }] }] } }));
  bad(bundle(), [3, 4]);
});

test("jpeg header: size and Exif", () => {
  assert.deepEqual(inspectJpeg(jpeg(800, 1200)), { width: 800, height: 1200, metadata: false });
  assert.equal(inspectJpeg(jpeg(800, 1200, true))?.metadata, true);
  const plain = [...jpeg(800, 1200)];
  const head = plain.slice(0, -2);
  const end = [0xff, 0xd9];
  const segment = (marker: number, text: string) =>
    [0xff, marker, 0, text.length + 2, ...[...text].map((c) => c.charCodeAt(0))];
  const scan = [...segment(0xda, "ab"), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
  const meta = (bytes: number[]) => inspectJpeg(new Uint8Array(bytes))?.metadata;
  assert.equal(meta([...head, ...scan, ...end]), false);
  assert.equal(meta([...head, ...segment(0xe2, "ICC_PROFILE\0x"), ...scan, ...end]), false);
  assert.equal(meta([...head, ...segment(0xe1, "Exif\0\0"), ...end]), true, "Exif after the frame header");
  assert.equal(meta([...head, ...segment(0xe1, "http://ns.adobe.com/xap/1.0/\0"), ...end]), true, "XMP");
  assert.equal(meta([...head, ...scan, ...segment(0xe1, "Exif\0\0"), ...end]), true, "after the coded data");
  assert.equal(meta([...head, ...segment(0xfe, "a comment"), ...end]), true);
  assert.equal(meta([...head, ...segment(0xed, "Photoshop"), ...end]), true);
  assert.equal(meta([...plain, 1, 2, 3]), true, "bytes after the end");
  assert.equal(inspectJpeg(new Uint8Array(head)), null, "no end marker");
  assert.equal(inspectJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null);
});

test("intake closed, waiting cap and the daily limit", async () => {
  assert.equal((await submitScript(fake({ open: false }).deps, ALICE, body())).status, 503);
  assert.equal((await submitScript(fake({ waiting: WAITING_CAP_BYTES }).deps, ALICE, body())).status, 503);
  const f = fake();
  const send = (n: number) => submitScript(f.deps, ALICE, body([3], { client_report_id: `123e4567-e89b-42d3-a456-42661417400${n}` }));
  for (const n of [1, 2, 3]) assert.equal((await send(n)).status, 200);
  assert.equal((await send(4)).status, 429);
});

test("one report per client_report_id; full round trip sends one email of each, none with the title in the subject", async () => {
  const f = fake();
  const first = await submitScript(f.deps, ALICE, body());
  const id = first.body.request_id as number;
  assert.equal((first.body.uploads as unknown[]).length, 3);
  const again = await submitScript(f.deps, ALICE, body());
  assert.equal(again.body.request_id, id);
  assert.equal(again.body.duplicate, true);
  assert.equal(f.reports.length, 1);
  assert.equal(f.mails.length, 0, "nothing is announced before the files have arrived");

  assert.equal((await confirmScript(f.deps, ALICE, id)).body.attachments_complete, false);
  f.upload(id);
  assert.equal((await confirmScript(f.deps, ALICE, id)).body.attachments_complete, true);
  await confirmScript(f.deps, ALICE, id);
  assert.equal(f.mails.length, 2);
  assert.deepEqual(f.mails.map((m) => [m.to.split("@")[0], m.audience]), [["alice", "applicant"], ["admin", "admin"]]);
  assert.deepEqual(f.thread, [f.mails.find((m) => m.to.startsWith("alice"))!.text]);
  assert.ok(f.mails.every((m) => !m.subject.includes("Made Up")));
  const admin = f.mails.find((m) => m.to.startsWith("admin"))!;
  assert.ok(!/Made Up|Speaker/.test(admin.subject + admin.text), "Robert's notice is number and link only");
  assert.equal((await uploadUrlsScript(f.deps, ALICE, id)).status, 409);
});

test("confirm refuses a wrong picture size, Exif, a false type and a bad bundle", async () => {
  for (const [b, page] of [
    [bundle(), jpeg(801, 1200)], [bundle(), jpeg(800, 1200, true)],
    [bundle(), new Uint8Array([0x89, 0x50, 0x4e, 0x47])], [bundle({ extra: 1 }), jpeg(800, 1200)],
  ] as const) {
    const f = fake();
    const id = (await submitScript(f.deps, ALICE, body())).body.request_id as number;
    f.upload(id, b, page);
    const r = await confirmScript(f.deps, ALICE, id);
    assert.equal(r.body.attachments_complete, false);
    assert.equal((r.body.rejected as string[]).length, 1);
    assert.equal(f.reports[0].state, "uploading");
    assert.equal(f.mails.length, 0);
  }
});

test("ownership: another account cannot confirm, re-upload or withdraw", async () => {
  const f = fake();
  const id = (await submitScript(f.deps, ALICE, body())).body.request_id as number;
  f.upload(id);
  for (const act of [confirmScript, uploadUrlsScript, withdrawScript]) {
    assert.equal((await act(f.deps, BOB, id)).status, 404);
  }
  assert.equal(f.reports[0].state, "uploading");
  assert.equal(f.objects.size, 3);
});

test("withdraw deletes files and description, is final and emails once", async () => {
  const f = fake();
  const id = (await submitScript(f.deps, ALICE, body())).body.request_id as number;
  f.upload(id);
  await confirmScript(f.deps, ALICE, id);
  f.mails.length = 0;
  assert.equal((await withdrawScript(f.deps, ALICE, id)).body.state, "withdrawn");
  assert.equal(f.objects.size, 0);
  assert.equal(f.files.length, 0);
  assert.equal(f.reports[0].description, "Withdrawn by the member.");
  assert.equal((await withdrawScript(f.deps, ALICE, id)).status, 200);
  assert.equal(f.mails.length, 1);
  assert.equal(f.mails[0].audience, "applicant", "member mail is branded");
  assert.equal((await confirmScript(f.deps, ALICE, id)).status, 409);
  const resent = await submitScript(f.deps, ALICE, body());
  assert.equal((resent.body.uploads as unknown[]).length, 0);
});

test("one member cannot fill the website: own byte share and waiting-report limit answer 429", async () => {
  assert.equal((await submitScript(fake({ mine: 75 * 1024 * 1024 }).deps, ALICE, body())).status, 429);
  assert.equal((await submitScript(fake({ limit: true }).deps, ALICE, body())).status, 429);
});

test("confirm reads nothing while a file is missing or bigger than declared, and re-reads are limited", async () => {
  const f = fake();
  const id = (await submitScript(f.deps, ALICE, body())).body.request_id as number;
  f.upload(id);
  const [first, second] = f.files;
  f.objects.delete(first.storage_path);
  assert.deepEqual((await confirmScript(f.deps, ALICE, id)).body.missing, ["page:3"]);
  f.upload(id);
  f.objects.set(second.storage_path, new Uint8Array(second.declared_size + 1));
  assert.deepEqual((await confirmScript(f.deps, ALICE, id)).body.rejected, ["preview:3"]);
  assert.ok(!f.objects.has(second.storage_path), "oversize file removed");
  assert.equal(f.reads.length, 0);
  // Right sizes, wrong picture: each try reads the files, so tries are counted.
  const statuses: number[] = [];
  for (let n = 0; n < 7; n++) {
    f.upload(id, bundle(), jpeg(801, 1200));
    statuses.push((await confirmScript(f.deps, ALICE, id)).status);
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 429]);
});

test("list returns the caller's own reports only, with id, date, title and status", async () => {
  const f = fake();
  const id = (await submitScript(f.deps, ALICE, body())).body.request_id as number;
  assert.deepEqual((await listScript(f.deps, BOB)).body.reports, []);
  const mine = (await listScript(f.deps, ALICE)).body.reports as Record<string, unknown>[];
  assert.equal(mine.length, 1);
  assert.equal(mine[0].request_id, id);
  assert.equal(mine[0].title, "The Made Up Play");
  assert.equal(mine[0].state, "uploading");
  assert.ok(mine[0].received_at);
});

