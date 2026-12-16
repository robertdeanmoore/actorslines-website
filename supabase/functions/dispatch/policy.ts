// Pure policy helpers for the dispatch function (no Deno APIs, so node --test can import them).

/** Manual triage guard: one run per request per window (enforced by public.rate_limit_hit). */
export const TRIAGE_REQUEST_WINDOW = "5 minutes";

export function triageRequestBucket(requestId: number): string {
  return `triage-req:${requestId}`;
}

/** Turnstile is required for every caller except an admin on the manual triage action.
 *  `isAdmin` must come from the server-side profiles.role lookup, never from the client. */
export function captchaRequired(action: string, isAdmin: boolean): boolean {
  return !(action === "triage-report" && isAdmin);
}

/** The two request types (migration 0037). Support = something is wrong; Enhancement = something to improve. */
export const REQUEST_KINDS = ["enhancement", "support"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

/** Absent or null means "enhancement" so an older client keeps working; any other unknown value is refused (null). */
export function parseKind(v: unknown): RequestKind | null {
  if (v === undefined || v === null) return "enhancement";
  return typeof v === "string" && (REQUEST_KINDS as readonly string[]).includes(v) ? (v as RequestKind) : null;
}

export function kindLabel(kind: RequestKind): string {
  return kind === "support" ? "Support" : "Enhancement";
}

/** Server-to-server proof for the `triage-app` action: the bearer token must equal the project's
 *  service-role key. Compared without early exit so timing does not reveal how much matched.
 *  A missing or empty key never matches (fails closed); the key is never logged by callers. */
export function isServerCall(authHeader: string | null | undefined, serviceKey: string | null | undefined): boolean {
  if (typeof authHeader !== "string" || typeof serviceKey !== "string" || serviceKey.length === 0) return false;
  const m = /^Bearer (.+)$/.exec(authHeader);
  if (!m) return false;
  const token = m[1];
  let diff = token.length ^ serviceKey.length;
  for (let i = 0; i < serviceKey.length; i++) {
    diff |= (token.charCodeAt(i % token.length) ?? 0) ^ serviceKey.charCodeAt(i);
  }
  return diff === 0;
}

export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const AUDIO_MAX_BYTES = 10 * 1024 * 1024;

export type AttachmentKind = "image" | "audio";
export type DeclaredAttachment = { kind: AttachmentKind; mime: string; size: number };

const MIME_RULES: Record<string, { kind: AttachmentKind; ext: string }> = {
  "image/jpeg": { kind: "image", ext: "jpg" },
  "image/png": { kind: "image", ext: "png" },
  "image/webp": { kind: "image", ext: "webp" },
  "audio/mp4": { kind: "audio", ext: "m4a" },
  "audio/aac": { kind: "audio", ext: "aac" },
  "audio/ogg": { kind: "audio", ext: "ogg" },
  "audio/mpeg": { kind: "audio", ext: "mp3" },
  "audio/webm": { kind: "audio", ext: "webm" },
};

export function validateAttachments(
  rawList: unknown,
): { ok: true; value: DeclaredAttachment[] } | { ok: false; error: string } {
  const attachments: DeclaredAttachment[] = [];
  if (rawList === undefined || rawList === null) return { ok: true, value: attachments };
  if (!Array.isArray(rawList) || rawList.length > 2) {
    return { ok: false, error: "At most one screenshot and one audio file" };
  }
  for (const raw of rawList) {
    const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const rule = typeof a.mime === "string" ? MIME_RULES[a.mime] : undefined;
    if (!rule) return { ok: false, error: "Attachment type not allowed" };
    if (a.kind !== rule.kind) return { ok: false, error: "Attachment kind does not match its type" };
    if (!Number.isInteger(a.size) || (a.size as number) <= 0) return { ok: false, error: "Attachment size missing" };
    const cap = rule.kind === "image" ? IMAGE_MAX_BYTES : AUDIO_MAX_BYTES;
    if ((a.size as number) > cap) return { ok: false, error: "Attachment too large" };
    if (attachments.some((x) => x.kind === rule.kind)) {
      return { ok: false, error: "At most one screenshot and one audio file" };
    }
    attachments.push({ kind: rule.kind, mime: a.mime as string, size: a.size as number });
  }
  return { ok: true, value: attachments };
}

export function storagePathFor(requestId: number, uuid: string, mime: string): string | null {
  const ext = MIME_RULES[mime]?.ext;
  if (!ext || !Number.isInteger(requestId) || requestId <= 0) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid)) return null;
  return `request/${requestId}/${uuid}.${ext}`;
}

export const FREQUENCIES = ["", "Every session", "Most sessions", "Occasionally", "Rarely, but it matters when I need it"];

export function requestFieldLimits(voiceNoteOnly: boolean): Record<string, readonly [number, number]> {
  return {
    title: [5, 80],
    goal: [voiceNoteOnly ? 0 : 30, 2000],
    where_in_app: [voiceNoteOnly ? 0 : 10, 300],
    how_it_works: [voiceNoteOnly ? 0 : 30, 2000],
    usage_frequency: [0, 100],
    extra_notes: [0, 2000],
  };
}

export function validateSubmitRequestBody(
  body: Record<string, unknown>,
): { ok: true; kind: RequestKind; voiceNoteOnly: boolean; clean: Record<string, string>; attachments: DeclaredAttachment[] } | { ok: false; error: string } {
  const kind = parseKind(body.kind);
  if (!kind) return { ok: false, error: 'Field "kind" must be "enhancement" or "support"' };

  if (body.voice_note_only !== undefined && typeof body.voice_note_only !== "boolean") {
    return { ok: false, error: 'Field "voice_note_only" must be a boolean' };
  }
  const voiceNoteOnly = body.voice_note_only === true;

  const clean: Record<string, string> = {};
  for (const [key, [min, max]] of Object.entries(requestFieldLimits(voiceNoteOnly))) {
    const v = typeof body[key] === "string" ? body[key].trim() : "";
    if (v.length < min || v.length > max) {
      return { ok: false, error: `Field "${key}" must be ${min}-${max} characters` };
    }
    clean[key] = v;
  }
  if (!FREQUENCIES.includes(clean.usage_frequency)) {
    return { ok: false, error: "Unknown usage_frequency" };
  }

  const attCheck = validateAttachments(body.attachments);
  if (!attCheck.ok) return attCheck;
  if (voiceNoteOnly && !attCheck.value.some((a) => a.kind === "audio")) {
    return { ok: false, error: "Voice-note-only requests require an audio attachment" };
  }

  return { ok: true, kind, voiceNoteOnly, clean, attachments: attCheck.value };
}
