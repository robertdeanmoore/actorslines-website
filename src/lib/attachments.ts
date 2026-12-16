export const ATTACHMENT_BUCKET = "request-attachments";
export const SIGNED_URL_SECONDS = 300;

export type AttachmentKind = "image" | "audio";
export type AttachmentStatus = "pending" | "confirmed" | "rejected" | "expunged";

export interface AttachmentRow {
  id: number;
  request_id: number;
  kind: AttachmentKind;
  declared_mime: string;
  declared_size: number;
  storage_path: string;
  status: AttachmentStatus;
  created_at: string;
  confirmed_at: string | null;
  expunged_at?: string | null;
  expunged_by?: string | null;
  transcript_text?: string | null;
  audio_classification?: "voice" | "non_voice" | "failed" | null;
  transcribed_at?: string | null;
}

export type AttachmentState = "viewable" | "incomplete" | "rejected" | "expunged";

export interface AttachmentItem {
  id: number;
  kind: AttachmentKind;
  state: AttachmentState;
  label: string;
  sizeLabel: string;
}

export interface AttachmentSummary {
  items: AttachmentItem[];
  incompleteFlag: boolean;
  headline: string;
}

const KIND_LABEL: Record<AttachmentKind, string> = {
  image: "Screenshot",
  audio: "Audio recording",
};

const KIND_ORDER: Record<AttachmentKind, number> = { image: 0, audio: 1 };

const STATE_BY_STATUS: Record<AttachmentStatus, AttachmentState> = {
  confirmed: "viewable",
  pending: "incomplete",
  rejected: "rejected",
  expunged: "expunged",
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const AUDIO_MIMES = new Set(["audio/mp4", "audio/aac", "audio/ogg", "audio/mpeg", "audio/webm"]);

const MIME_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mp4a-latm": "audio/mp4",
  "audio/mp3": "audio/mpeg",
  "audio/x-aac": "audio/aac",
  "application/ogg": "audio/ogg",
  "video/webm": "audio/webm",
};

const EXT_MIMES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".webm": "audio/webm",
};

export type NormalizedAttachment =
  | { ok: true; kind: "image" | "audio"; mime: string; size: number }
  | { ok: false; error: string };

export function normalizeAttachmentFile(
  file: { name: string; type: string; size: number },
  slot?: AttachmentKind,
): NormalizedAttachment {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "File is empty." };
  }
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  const raw = (file.type ?? "").split(";")[0].trim().toLowerCase();
  let mime = raw === "" ? "" : MIME_ALIASES[raw] ?? raw;
  // Windows browsers often report .m4a files as video/mp4.
  if (raw === "video/mp4" && (ext === ".m4a" || slot === "audio")) {
    mime = "audio/mp4";
  }
  let resolved = mime;
  let extFallback = false;
  if (resolved === "") {
    resolved = EXT_MIMES[ext] ?? "";
    extFallback = true;
  }
  if (IMAGE_MIMES.has(resolved)) {
    if (file.size > MAX_IMAGE_BYTES) {
      return { ok: false, error: "Images must be 5 MB or smaller." };
    }
    return { ok: true, kind: "image", mime: resolved, size: file.size };
  }
  if (AUDIO_MIMES.has(resolved)) {
    if (file.size > MAX_AUDIO_BYTES) {
      return { ok: false, error: "Audio files must be 10 MB or smaller." };
    }
    return { ok: true, kind: "audio", mime: resolved, size: file.size };
  }
  return {
    ok: false,
    error: extFallback
      ? "Unsupported file type. Please attach a PNG, JPG or WebP image, or an M4A, AAC, OGG, MP3 or WebM recording."
      : "That file type is not supported. Please attach a PNG, JPG or WebP image, or an M4A, AAC, OGG, MP3 or WebM recording.",
  };
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "unknown";
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(1)} GB`;
}

export function attachmentState(row: AttachmentRow): AttachmentState {
  return STATE_BY_STATUS[row.status];
}

export function summariseAttachments(
  rows: AttachmentRow[],
  attachmentsComplete: boolean | null | undefined,
): AttachmentSummary {
  const items: AttachmentItem[] = rows
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      state: attachmentState(row),
      label: KIND_LABEL[row.kind],
      sizeLabel: formatBytes(row.declared_size),
    }))
    .sort((a, b) => {
      const diff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      return diff !== 0 ? diff : a.id - b.id;
    });

  const hasPending = rows.some((row) => row.status === "pending");
  const incompleteFlag = attachmentsComplete === false || hasPending;

  let headline: string;
  if (rows.length === 0 && !incompleteFlag) {
    headline = "No attachments";
  } else if (incompleteFlag) {
    headline = "Attachment upload incomplete";
  } else {
    headline = rows.length === 1 ? "1 attachment" : `${rows.length} attachments`;
  }

  return { items, incompleteFlag, headline };
}

export function deviceSummary(req: {
  source?: string | null;
  app_version?: string | null;
  device_model?: string | null;
  android_sdk?: number | null;
}): string | null {
  if (req.source !== "app") return null;
  const parts: string[] = [];
  if (req.app_version && req.app_version.trim()) parts.push(`App ${req.app_version.trim()}`);
  if (req.device_model && req.device_model.trim()) parts.push(req.device_model.trim());
  if (req.android_sdk != null) parts.push(`Android API ${req.android_sdk}`);
  return parts.length > 0 ? parts.join(" · ") : "Sent from the Android app";
}
