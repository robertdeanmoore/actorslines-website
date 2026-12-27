// Pure rules for script problem reports (WIP #255 P8, data contract v1). No Deno APIs, no imports from
// outside this directory. Everything a phone sends is checked against an allow-list: an unknown field
// is refused, because the usual way text from an unchosen page would leak is an extra field (C4 (h)).

export const CONTRACT_VERSION = 1;
export const CONSENT_VERSIONS = ["script-report-1"];
export const MAX_PAGES = 10;
export const PAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PREVIEW_MAX_BYTES = 200 * 1024;
export const BUNDLE_MAX_BYTES = 2 * 1024 * 1024;
export const REPORT_MAX_BYTES = 25 * 1024 * 1024;
export const WAITING_CAP_BYTES = 500 * 1024 * 1024;
/** One member's share of the website, so one member cannot close intake for everyone. */
export const USER_CAP_BYTES = 3 * REPORT_MAX_BYTES;
export const SCRIPT_PER_DAY = 3;
export const MAX_PIXELS = 30_000_000;
export const PROBLEMS = [
  "speaker_names", "split_or_joined", "directions_as_speech", "words_wrong", "wrong_order", "other",
];
export const CHECK_NAMES = ["dark_area", "black_edges", "skew", "spread", "low_resolution", "blank", "blur"];
export const WITHDRAWN_DESCRIPTION = "Withdrawn by the member.";

export type FileRole = "page" | "preview" | "bundle";
export type DeclaredFile = { role: FileRole; pageNo: number | null; mime: string; size: number };
export type ReportPage = { pageNo: number; printedPage: string | null; checks: Record<string, unknown> };
export type ScriptReport = {
  clientReportId: string;
  title: string;
  edition: string | null;
  description: string;
  consentVersion: string;
  consentAt: string;
  appVersion: string | null;
  deviceModel: string | null;
  androidSdk: number | null;
  pages: ReportPage[];
  files: DeclaredFile[];
};
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): boolean =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const onlyKeys = (o: Obj, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));
const clean = (v: string) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function optionalText(v: unknown, max: number): string | null {
  return typeof v === "string" && clean(v) ? clean(v).slice(0, max) : null;
}

function checkPageChecks(v: unknown): boolean {
  if (!isObj(v) || !onlyKeys(v, [...CHECK_NAMES, "lines_read", "unknown_speaker_lines", "problems"])) return false;
  for (const name of CHECK_NAMES) {
    const c = v[name];
    if (c === undefined) continue;
    if (!isObj(c) || !onlyKeys(c, ["value", "flag"]) || !Number.isFinite(c.value) || typeof c.flag !== "boolean") return false;
  }
  for (const name of ["lines_read", "unknown_speaker_lines"]) {
    if (v[name] !== undefined && !isInt(v[name], 0, 10000)) return false;
  }
  const p = v.problems;
  return p === undefined || (Array.isArray(p) && p.length <= PROBLEMS.length && p.every((x) => PROBLEMS.includes(x as string)));
}

export function flagCount(checks: Obj): number {
  return CHECK_NAMES.filter((n) => isObj(checks[n]) && (checks[n] as Obj).flag === true).length;
}

/** The page with most scan flags, then most unknown-speaker lines. */
export function worstPage(pages: ReportPage[]): number {
  const score = (p: ReportPage) => flagCount(p.checks) * 100000 + Number(p.checks.unknown_speaker_lines ?? 0);
  return pages.reduce((a, b) => (score(b) > score(a) ? b : a)).pageNo;
}

/** Validates the `submit` body of a script report. Never throws. */
export function validateScriptSubmit(body: unknown, nowMs: number): Result<ScriptReport> {
  if (!isObj(body)) return fail("Invalid request body");
  if (body.contract_version !== CONTRACT_VERSION) return fail("This app version is not supported. Please update the app.");
  const id = body.client_report_id;
  if (typeof id !== "string" || !UUID_RE.test(id)) return fail('Field "client_report_id" must be a UUID');
  const title = typeof body.subject === "string" ? clean(body.subject).replace(/\s+/g, " ") : "";
  if (title.length < 1 || title.length > 120) return fail('Field "subject" must be 1-120 characters');
  if (body.edition !== undefined && body.edition !== null && (typeof body.edition !== "string" || body.edition.length > 120)) {
    return fail('Field "edition" must be at most 120 characters');
  }
  const description = typeof body.description === "string" ? clean(body.description) : "";
  if (description.length < 10 || description.length > 4000) return fail('Field "description" must be 10-4000 characters');
  if (body.voice_note_only === true) return fail("A script report cannot carry a voice note");
  // Two separate ticks (Holly ruling 1): using the pages, and being allowed to share them.
  if (body.consent_use !== true || body.consent_share !== true) return fail("Both consent boxes must be ticked");
  if (typeof body.consent_version !== "string" || !CONSENT_VERSIONS.includes(body.consent_version)) {
    return fail("Unknown consent version. Please update the app.");
  }
  const at = typeof body.consent_at === "string" ? Date.parse(body.consent_at) : NaN;
  // A day of slack for a phone clock that is wrong; an offline report may be up to 7 days old.
  if (!Number.isFinite(at) || at > nowMs + 86400000 || at < nowMs - 31 * 86400000) {
    return fail('Field "consent_at" is missing or out of range');
  }
  if (body.android_sdk !== undefined && body.android_sdk !== null && !isInt(body.android_sdk, 1, 99)) {
    return fail('Field "android_sdk" must be a whole number from 1 to 99');
  }

  if (!Array.isArray(body.pages) || body.pages.length < 1 || body.pages.length > MAX_PAGES) {
    return fail(`Choose 1 to ${MAX_PAGES} pages`);
  }
  const pages: ReportPage[] = [];
  for (const raw of body.pages) {
    if (!isObj(raw) || !onlyKeys(raw, ["page_no", "printed_page", "page_checks"]) || !isInt(raw.page_no, 1, 100000)) {
      return fail("Bad page entry");
    }
    const printed = raw.printed_page ?? null;
    if (printed !== null && (typeof printed !== "string" || printed.length > 12)) return fail("Bad page number text");
    const checks = raw.page_checks ?? {};
    if (!checkPageChecks(checks)) return fail("Bad page checks");
    if (pages.some((p) => p.pageNo === raw.page_no)) return fail("A page is listed twice");
    pages.push({ pageNo: raw.page_no as number, printedPage: printed as string | null, checks: checks as Obj });
  }

  if (!Array.isArray(body.files) || body.files.length !== pages.length * 2 + 1) {
    return fail("Each page needs one picture and one preview, plus one data file");
  }
  const files: DeclaredFile[] = [];
  let total = 0;
  for (const raw of body.files) {
    if (!isObj(raw)) return fail("Bad file entry");
    const role = raw.role as FileRole;
    const max = role === "page" ? PAGE_MAX_BYTES : role === "preview" ? PREVIEW_MAX_BYTES : role === "bundle" ? BUNDLE_MAX_BYTES : 0;
    if (!max) return fail("Unknown file role");
    const mime = role === "bundle" ? "application/json" : "image/jpeg";
    if (raw.mime !== mime) return fail("File type not allowed");
    if (!isInt(raw.size, 1, max)) return fail("File too large or size missing");
    const pageNo = role === "bundle" ? null : (raw.page_no as number);
    if (role !== "bundle" && !pages.some((p) => p.pageNo === pageNo)) return fail("A file names a page that was not chosen");
    if (files.some((f) => f.role === role && f.pageNo === pageNo)) return fail("A file is listed twice");
    files.push({ role, pageNo, mime, size: raw.size as number });
    total += raw.size as number;
  }
  if (total > REPORT_MAX_BYTES) return fail("These pages are too large to send together");

  return {
    ok: true,
    value: {
      clientReportId: id.toLowerCase(), title, edition: optionalText(body.edition, 120), description,
      consentVersion: body.consent_version, consentAt: new Date(at).toISOString(),
      appVersion: optionalText(body.app_version, 40), deviceModel: optionalText(body.device_model, 80),
      androidSdk: (body.android_sdk as number | null | undefined) ?? null,
      pages, files,
    },
  };
}

/** `script/{request_id}/{uuid}.{jpg|json}`: matches the CHECK in migration 0056. */
export function scriptStoragePath(requestId: number, uuid: string, role: FileRole): string {
  return `script/${requestId}/${uuid}.${role === "bundle" ? "json" : "jpg"}`;
}

/**
 * Size, and whether the file carries anything but a picture. Every segment is walked, including those after
 * the frame header and between scans. A picture written fresh on the phone holds only APP0 (JFIF) and perhaps
 * an ICC colour profile, so Exif, XMP (APP1), comments, any other APP segment and bytes after the end are all
 * "metadata". null = not a whole JPEG with one frame.
 */
export function inspectJpeg(b: Uint8Array): { width: number; height: number; metadata: boolean } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let i = 2;
  let metadata = false;
  let size: { width: number; height: number } | null = null;
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd9) return size ? { ...size, metadata: metadata || i + 2 < b.length } : null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    if (i + 4 > b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    if (marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && !isIccProfile(b, marker, i))) metadata = true;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (size || len < 7) return null;
      size = { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    }
    i += 2 + len;
    if (marker === 0xda) {
      // Skip the coded data: the next real marker is FF followed by neither 00 nor a restart marker.
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0x00 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
    }
  }
  return null;
}

function isIccProfile(b: Uint8Array, marker: number, at: number): boolean {
  return marker === 0xe2 && String.fromCharCode(...b.subarray(at + 4, at + 15)) === "ICC_PROFILE";
}

// --- bundle.json -----------------------------------------------------------

const PROFILE_BOOLEANS = [
  "nameCaseAllCaps", "hasItalics", "italicsReliable", "cueRequiresSeparator", "centeredCues",
  "cueNoSeparator", "commaAsideCues", "locationHeadings", "gapSceneChanges", "bracketedDirections",
];
const PROFILE_FRACTIONS = ["dialogueLeftFrac", "directionLeftFrac"];

const norm = (s: string) => s.toUpperCase().replace(/\s+/g, " ").trim();
const str = (v: unknown, max = 4000): boolean => typeof v === "string" && v.length <= max;
const optional = (v: unknown, check: (x: unknown) => boolean): boolean => v === undefined || v === null || check(v);
const list = (v: unknown, max: number, check: (x: unknown) => boolean): boolean =>
  Array.isArray(v) && v.length <= max && v.every(check);

const isBox = (v: unknown) => isObj(v) && onlyKeys(v, ["l", "t", "r", "b"]) && Object.values(v).every((n) => Number.isInteger(n));
const isWord = (v: unknown) =>
  isObj(v) && onlyKeys(v, ["text", "box", "italic"]) && str(v.text) && optional(v.box, isBox);
const isOcrLine = (v: unknown) =>
  isObj(v) && onlyKeys(v, ["text", "box", "italic", "words"]) && str(v.text) && optional(v.box, isBox) &&
  optional(v.words, (w) => list(w, 2000, isWord));
const isBlock = (v: unknown) =>
  isObj(v) && onlyKeys(v, ["text", "box", "lines"]) && str(v.text, 100000) && optional(v.box, isBox) &&
  optional(v.lines, (l) => list(l, 2000, isOcrLine));
const isOcrPage = (v: unknown) =>
  isObj(v) && onlyKeys(v, ["width", "height", "blocks", "detectedHighlight"]) && isInt(v.width, 1, 20000) &&
  isInt(v.height, 1, 20000) && optional(v.blocks, (b) => list(b, 2000, isBlock)) &&
  optional(v.detectedHighlight, (h) => str(h, 20));

function isParse(v: unknown, chosen: Set<number>): boolean {
  if (!isObj(v) || !onlyKeys(v, ["lines", "detectedCharacters", "unknownWords", "suggestedAct", "suggestedScene"])) return false;
  const onChosen = (n: unknown) => chosen.has(n as number);
  const line = (l: unknown) =>
    isObj(l) && onlyKeys(l, ["kind", "text", "speaker", "confidence", "pageIndex", "spans", "stageDirectionType", "stageDirectionCharacters"]) &&
    str(l.kind, 40) && str(l.text, 20000) && optional(l.speaker, (s) => str(s, 200)) &&
    optional(l.confidence, Number.isFinite) && onChosen(l.pageIndex) &&
    optional(l.spans, (s) => list(s, 200, (x) => isObj(x) && onlyKeys(x, ["pageIndex", "box"]) && onChosen(x.pageIndex) && isBox(x.box))) &&
    optional(l.stageDirectionType, Number.isInteger) &&
    optional(l.stageDirectionCharacters, (c) => list(c, 100, (x) => str(x, 200)));
  const names = (x: unknown) => list(x, 500, (s) => str(s, 200));
  return list(v.lines, 5000, line) && optional(v.detectedCharacters, names) && optional(v.unknownWords, names) &&
    optional(v.suggestedAct, Number.isInteger) && optional(v.suggestedScene, Number.isInteger);
}

/** Layout switches and numbers only. Header text and misread names must appear on a chosen page. */
function isLayout(v: unknown, pageText: string, cast: string[]): boolean {
  if (!isObj(v) || !onlyKeys(v, [...PROFILE_BOOLEANS, ...PROFILE_FRACTIONS, "cueSeparator", "runningHeaderText", "speakerAliases"])) return false;
  if (!PROFILE_BOOLEANS.every((k) => v[k] === undefined || typeof v[k] === "boolean")) return false;
  if (!PROFILE_FRACTIONS.every((k) => optional(v[k], Number.isFinite))) return false;
  if (v.cueSeparator !== undefined && !(typeof v.cueSeparator === "string" && v.cueSeparator.length === 1)) return false;
  const header = v.runningHeaderText;
  if (header !== undefined && header !== null) {
    if (typeof header !== "string" || header.length > 120 || !norm(header) || !pageText.includes(norm(header))) return false;
  }
  const aliases = v.speakerAliases;
  if (aliases !== undefined && aliases !== null) {
    if (!isObj(aliases) || Object.keys(aliases).length > 200) return false;
    const names = cast.map(norm);
    for (const [from, to] of Object.entries(aliases)) {
      if (!pageText.includes(norm(from)) || typeof to !== "string" || !names.includes(norm(to))) return false;
    }
  }
  return true;
}

const BUNDLE_KEYS = [
  "contract_version", "app_version", "parser_version", "device_model", "android_sdk", "flow", "source_kind", "force_book",
  "use_ai_refiner", "ai_applied", "cast", "starting_speaker", "profile", "pages", "plain_parse", "final_parse",
];

/** Checks bundle.json against the pages the report declared. `sizes` returns each page picture's size. */
export function validateBundle(bundle: unknown, pageNos: number[]): Result<Map<number, { width: number; height: number }>> {
  if (!isObj(bundle) || !onlyKeys(bundle, BUNDLE_KEYS)) return fail("bundle: unknown field");
  if (bundle.contract_version !== CONTRACT_VERSION) return fail("bundle: unknown version");
  if (!["whole_play", "single_scene"].includes(bundle.flow as string)) return fail("bundle: bad flow");
  for (const k of ["app_version", "parser_version", "device_model", "source_kind", "starting_speaker"]) {
    if (!optional(bundle[k], (x) => str(x, 200))) return fail(`bundle: bad ${k}`);
  }
  for (const k of ["force_book", "use_ai_refiner", "ai_applied"]) {
    if (!optional(bundle[k], (x) => typeof x === "boolean")) return fail(`bundle: bad ${k}`);
  }
  if (!optional(bundle.android_sdk, (x) => isInt(x, 1, 99))) return fail("bundle: bad android_sdk");
  // Character names as plain strings: an object (which could carry a performer's name) is refused.
  if (!list(bundle.cast, 200, (x) => str(x, 80))) return fail("bundle: cast must be character names only");

  const chosen = new Set(pageNos);
  const sizes = new Map<number, { width: number; height: number }>();
  const texts: string[] = [];
  if (!Array.isArray(bundle.pages) || bundle.pages.length !== pageNos.length) return fail("bundle: pages do not match");
  for (const p of bundle.pages) {
    if (!isObj(p) || !onlyKeys(p, ["page_no", "source_sheet", "was_two_up", "split_confident", "rotation_degrees", "ocr"])) {
      return fail("bundle: bad page");
    }
    if (!chosen.has(p.page_no as number) || sizes.has(p.page_no as number) || !isOcrPage(p.ocr)) return fail("bundle: bad page");
    if (!optional(p.source_sheet, Number.isInteger) || !optional(p.rotation_degrees, Number.isFinite) ||
      !optional(p.was_two_up, (x) => typeof x === "boolean") || !optional(p.split_confident, (x) => typeof x === "boolean")) {
      return fail("bundle: bad page");
    }
    const ocr = p.ocr as { width: number; height: number; blocks?: { text: string; lines?: { text: string }[] }[] };
    sizes.set(p.page_no as number, { width: ocr.width, height: ocr.height });
    for (const b of ocr.blocks ?? []) {
      texts.push(b.text);
      for (const l of b.lines ?? []) texts.push(l.text);
    }
  }

  const pageText = norm(texts.join(" "));
  const cast = bundle.cast as string[];
  const profile = bundle.profile;
  if (profile !== undefined && profile !== null) {
    if (!isObj(profile) || !onlyKeys(profile, ["stored", "used"])) return fail("bundle: bad profile");
    for (const layout of [profile.stored, profile.used]) {
      if (layout !== undefined && layout !== null && !isLayout(layout, pageText, cast)) return fail("bundle: bad profile");
    }
  }
  if (!isParse(bundle.plain_parse, chosen)) return fail("bundle: bad plain_parse");
  if (!optional(bundle.final_parse, (x) => isParse(x, chosen))) return fail("bundle: bad final_parse");
  return { ok: true, value: sizes };
}

// --- emails (wording file sections 2.1 and 2.6). No title in a subject line, ever. -----------

const SITE = "https://actorslines.app";

export function receivedEmail(name: string, id: number, pages: number, title: string): { subject: string; text: string } {
  return {
    subject: `We have your script report, number ${id}`,
    text: `Hello ${name},\n\nThank you for sending us ${pages} pages of "${title}". Your report number is ${id}.\n\n` +
      "A person will look at them. We cannot say how long that will take, but we will email you when there is an outcome. " +
      "We do not give your pages to any online AI service or AI assistant.\n\n" +
      `You can follow the report, add a message or withdraw it here: ${SITE}/requests/${id}\n\nRobert\nActors Lines`,
  };
}

export function withdrawnEmail(name: string, id: number): { subject: string; text: string } {
  return {
    subject: `Your script report, number ${id}: withdrawn`,
    text: `Hello ${name},\n\nYou have withdrawn report ${id}. We have stopped work on it and are deleting the pages and your ` +
      "description, normally within a day. System snapshots may hold a copy for up to 7 days after that.\n\nRobert\nActors Lines",
  };
}

/** Robert's notification: number and link only (C4 (b)). */
export function adminNoticeEmail(id: number): { subject: string; text: string } {
  return { subject: `New script report #${id}`, text: `A script problem report has arrived.\n\n${SITE}/admin/requests/${id}\n` };
}
