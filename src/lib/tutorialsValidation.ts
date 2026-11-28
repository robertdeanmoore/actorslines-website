export interface TutorialSlot {
  slot_number: number;
  video_id: string | null;
  title: string;
  description: string;
  duration: string;
  vertical: boolean;
  is_active: boolean;
  updated_at: string;
  updated_by: string | null;
}

export type TutorialFieldName = "videoInput" | "title" | "description" | "duration";

export type TutorialFieldErrors = Partial<Record<TutorialFieldName, string>>;

export interface TutorialFormInput {
  videoInput: string;
  title: string;
  description: string;
  duration: string;
}

export interface ValidatedTutorialPayload {
  video_id: string;
  title: string;
  description: string;
  duration: string;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const DURATION_RE = /^\d{1,3}:[0-5]\d(:[0-5]\d)?$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtube-nocookie.com",
  "youtube-nocookie.com",
]);

/**
 * Extracts and validates an 11-character YouTube video ID from a raw ID or
 * allowlisted YouTube URL (watch, youtu.be, shorts, embed).
 */
export function parseYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (VIDEO_ID_RE.test(trimmed)) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;

  if (host === "youtu.be") {
    const match = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname);
    return match ? match[1] : null;
  }

  if (url.pathname === "/watch") {
    const v = url.searchParams.get("v");
    return v && VIDEO_ID_RE.test(v) ? v : null;
  }

  const pathMatch = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname);
  return pathMatch ? pathMatch[1] : null;
}

export function validateTutorialFields(
  input: TutorialFormInput,
): { valid: true; data: ValidatedTutorialPayload } | { valid: false; errors: TutorialFieldErrors } {
  const errors: TutorialFieldErrors = {};

  const videoId = parseYouTubeVideoId(input.videoInput);
  if (!videoId) {
    errors.videoInput = "Enter a valid YouTube link or 11-character video ID.";
  }

  const title = input.title.trim();
  if (title.length < 1 || title.length > 120) {
    errors.title = title.length === 0 ? "Title is required." : "Title must be 120 characters or fewer.";
  }

  const description = input.description.trim();
  if (description.length > 500) {
    errors.description = "Description must be 500 characters or fewer.";
  }

  const duration = input.duration.trim();
  if (!duration || duration.length > 16 || !DURATION_RE.test(duration)) {
    errors.duration = "Use m:ss format, e.g. 2:45.";
  }

  if (Object.keys(errors).length > 0 || !videoId) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      video_id: videoId,
      title,
      description,
      duration,
    },
  };
}

/**
 * Pure AAL2 + admin role check. Note: AuthContext's `needsMfa` is false for
 * trusted-device sessions at aal1, so `currentLevel === "aal2"` is mandatory.
 */
export function isAdminAal2Session(params: {
  profile: { role: string } | null;
  needsMfa: boolean;
  currentLevel: string | null | undefined;
}): boolean {
  return Boolean(
    params.profile &&
      params.profile.role === "admin" &&
      !params.needsMfa &&
      params.currentLevel === "aal2",
  );
}

export type TutorialsAdminAccess = "admin" | "stepup" | "public";

/**
 * Decides the /tutorials admin state. "admin" only at aal2 (Holly rule: no write controls or admin
 * queries below aal2). An admin who is enrolled in 2FA (nextLevel aal2) but sits at aal1, for example
 * through a trusted-device sign-in, gets "stepup": a code prompt, still with no admin controls or queries.
 * Anything else, including an unreadable level, is "public" (fail closed).
 */
export function resolveTutorialsAdminAccess(params: {
  profile: { role: string } | null;
  needsMfa: boolean;
  currentLevel: string | null | undefined;
  nextLevel: string | null | undefined;
}): TutorialsAdminAccess {
  if (isAdminAal2Session(params)) return "admin";
  if (
    params.profile &&
    params.profile.role === "admin" &&
    !params.needsMfa &&
    params.currentLevel !== "aal2" &&
    params.nextLevel === "aal2"
  ) {
    return "stepup";
  }
  return "public";
}
