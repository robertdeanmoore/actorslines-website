import type {
  BentoContent,
  BentoItemContent,
  FrontPageContent,
  FrontPageSectionKey,
  HeroContent,
  KbPromoContent,
  ScreenshotSlotContent,
  ScreenshotsContent,
  TrustContent,
} from "../content/frontPageDefaults";

export type FrontPageSectionData = FrontPageContent[FrontPageSectionKey];

export type SectionValidation<T> =
  | { valid: true; data: T }
  | { valid: false; error: string; fieldErrors?: Record<string, string> };

export const FRONT_PAGE_LIMITS = {
  hero: { titleMain: 28, titleAccent: 18, lead: 180, imageAlt: 160 },
  bento: { title: 50, itemsMin: 1, itemsMax: 12, itemTitle: 40, itemBody: 140 },
  screenshots: { eyebrow: 30, title: 50, captionTitle: 40, captionBody: 160, imageAlt: 160 },
  trust: { title: 50, lines: 3, line: 180 },
  kb_promo: { title: 50, body: 240 },
} as const;

const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/;
const MAX_UPLOAD_BYTES = 2097152;
const DEFAULT_SUPABASE_ORIGIN = "https://dicywovaxxuwnkidinpn.supabase.co";
const FRONT_PAGE_ASSET_PREFIX_PATH = "/storage/v1/object/public/front-page-assets/";

const APP_SCREENSHOT_URL_RE = /^\/app-screenshots\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/;
const IMAGES_URL_RE = /^\/images\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/;
const ASSET_REL_PATH_RE = /^[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/;

export function getSupabaseOrigin(): string {
  const env =
    typeof import.meta !== "undefined"
      ? (import.meta as { env?: Record<string, string | undefined> }).env
      : undefined;
  const raw = env?.VITE_SUPABASE_URL?.trim();
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      // Fall back to default origin if VITE_SUPABASE_URL is malformed.
    }
  }
  return DEFAULT_SUPABASE_ORIGIN;
}

interface NormalizedText {
  error: string | null;
  value: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function fail(error: string, fieldErrors?: Record<string, string>) {
  if (fieldErrors && Object.keys(fieldErrors).length > 0) {
    return { valid: false as const, error, fieldErrors };
  }
  return { valid: false as const, error };
}

function normalizeText(value: unknown, max: number): NormalizedText {
  if (typeof value !== "string") return { error: "This field is required.", value: "" };
  if (CONTROL_CHARS_RE.test(value)) {
    return { error: "Must not contain control characters.", value: "" };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return { error: "This field is required.", value: "" };
  if (trimmed.length > max) return { error: `Must be ${max} characters or fewer.`, value: trimmed };
  return { error: null, value: trimmed };
}

function normalizeImageUrl(value: unknown): NormalizedText {
  if (typeof value !== "string") return { error: "Image URL is required.", value: "" };
  const trimmed = value.trim();
  return { error: validateFrontPageImageUrl(trimmed), value: trimmed };
}

export function validateFrontPageImageUrl(url: string): string | null {
  if (typeof url !== "string") return "Image URL is required.";
  const trimmed = url.trim();
  if (trimmed.length === 0) return "Image URL is required.";
  if (CONTROL_CHARS_RE.test(trimmed)) return "Image URL must not contain control characters.";
  if (trimmed.includes("..")) return "Image URL must not contain '..'.";
  if (trimmed.includes("?") || trimmed.includes("#")) {
    return "Image URL must not contain a query or fragment.";
  }
  const supabasePrefix = `${getSupabaseOrigin()}${FRONT_PAGE_ASSET_PREFIX_PATH}`;
  if (
    APP_SCREENSHOT_URL_RE.test(trimmed) ||
    IMAGES_URL_RE.test(trimmed) ||
    (trimmed.startsWith(supabasePrefix) &&
      ASSET_REL_PATH_RE.test(trimmed.slice(supabasePrefix.length)))
  ) {
    return null;
  }
  return "Enter an /app-screenshots, /images or front-page-assets image path ending in .png, .jpg, .jpeg or .webp.";
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((byte, index) => bytes[index] === byte);
}

export function validateImageUploadFile(
  file: { name: string; type: string; size: number },
  bytes: Uint8Array,
): string | null {
  const extension = extensionOf(file.name);
  if (extension !== "png" && extension !== "jpg" && extension !== "jpeg" && extension !== "webp") {
    return "Use a PNG, JPG or WebP image.";
  }
  if (file.type !== "image/png" && file.type !== "image/jpeg" && file.type !== "image/webp") {
    return "Use a PNG, JPG or WebP image.";
  }
  if (!(file.size > 0) || file.size > MAX_UPLOAD_BYTES) {
    return "The image must be larger than 0 bytes and no more than 2 MB.";
  }
  if (file.type === "image/png") {
    if (!startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
      return "The file content is not a valid PNG image.";
    }
    return null;
  }
  if (file.type === "image/jpeg") {
    if (!startsWith(bytes, [0xff, 0xd8, 0xff])) {
      return "The file content is not a valid JPEG image.";
    }
    return null;
  }
  const riff =
    bytes.length >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const webp =
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (!riff || !webp) return "The file content is not a valid WebP image.";
  return null;
}

export function validatePortraitAspect(width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return "The image dimensions could not be read.";
  }
  if (width < 540) return "The image must be at least 540 pixels wide.";
  if (!(height > width)) return "The image must be portrait, taller than it is wide.";
  const ratio = width / height;
  if (ratio < 0.4 || ratio > 0.62) {
    return "The image must be portrait with a width-to-height ratio between 0.40 and 0.62.";
  }
  return null;
}

function optionalPositiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

export function validateHeroContent(input: unknown): SectionValidation<HeroContent> {
  const record = asRecord(input);
  if (!record) return fail("Hero content must be an object.");
  const fieldErrors: Record<string, string> = {};

  const titleMain = normalizeText(record.titleMain, FRONT_PAGE_LIMITS.hero.titleMain);
  if (titleMain.error) fieldErrors.titleMain = titleMain.error;
  const titleAccent = normalizeText(record.titleAccent, FRONT_PAGE_LIMITS.hero.titleAccent);
  if (titleAccent.error) fieldErrors.titleAccent = titleAccent.error;
  const lead = normalizeText(record.lead, FRONT_PAGE_LIMITS.hero.lead);
  if (lead.error) fieldErrors.lead = lead.error;
  const imageUrl = normalizeImageUrl(record.imageUrl);
  if (imageUrl.error) fieldErrors.imageUrl = imageUrl.error;
  const imageAlt = normalizeText(record.imageAlt, FRONT_PAGE_LIMITS.hero.imageAlt);
  if (imageAlt.error) fieldErrors.imageAlt = imageAlt.error;

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Fix the highlighted hero fields.", fieldErrors);
  }
  const imageWidth = optionalPositiveInt(record.imageWidth);
  const imageHeight = optionalPositiveInt(record.imageHeight);
  const data: HeroContent = {
    titleMain: titleMain.value,
    titleAccent: titleAccent.value,
    lead: lead.value,
    imageUrl: imageUrl.value,
    imageAlt: imageAlt.value,
  };
  if (imageWidth !== undefined && imageHeight !== undefined) {
    data.imageWidth = imageWidth;
    data.imageHeight = imageHeight;
  }
  return {
    valid: true,
    data,
  };
}

export function validateBentoContent(input: unknown): SectionValidation<BentoContent> {
  const record = asRecord(input);
  if (!record) return fail("Bento content must be an object.");
  const fieldErrors: Record<string, string> = {};

  const title = normalizeText(record.title, FRONT_PAGE_LIMITS.bento.title);
  if (title.error) fieldErrors.title = title.error;

  const items: BentoItemContent[] = [];
  if (!Array.isArray(record.items)) {
    fieldErrors.items = "Items must be a list.";
  } else if (
    record.items.length < FRONT_PAGE_LIMITS.bento.itemsMin ||
    record.items.length > FRONT_PAGE_LIMITS.bento.itemsMax
  ) {
    fieldErrors.items = `Use between ${FRONT_PAGE_LIMITS.bento.itemsMin} and ${FRONT_PAGE_LIMITS.bento.itemsMax} items.`;
  } else {
    record.items.forEach((item, index) => {
      const itemRecord = asRecord(item);
      if (!itemRecord) {
        fieldErrors[`items.${index}`] = "Each item must be an object.";
        return;
      }
      const itemTitle = normalizeText(itemRecord.title, FRONT_PAGE_LIMITS.bento.itemTitle);
      if (itemTitle.error) fieldErrors[`items.${index}.title`] = itemTitle.error;
      const itemBody = normalizeText(itemRecord.body, FRONT_PAGE_LIMITS.bento.itemBody);
      if (itemBody.error) fieldErrors[`items.${index}.body`] = itemBody.error;
      items.push({ title: itemTitle.value, body: itemBody.value });
    });
  }

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Fix the highlighted bento fields.", fieldErrors);
  }
  return { valid: true, data: { title: title.value, items } };
}

function validateScreenshotSlot(
  input: unknown,
  keyPrefix: string,
): { errors: Record<string, string>; value: ScreenshotSlotContent } {
  const errors: Record<string, string> = {};
  const value: ScreenshotSlotContent = {
    imageUrl: "",
    imageAlt: "",
    captionTitle: "",
    captionBody: "",
  };
  const record = asRecord(input);
  if (!record) {
    errors[keyPrefix] = "Each screenshot must be an object.";
    return { errors, value };
  }
  const imageUrl = normalizeImageUrl(record.imageUrl);
  if (imageUrl.error) errors[`${keyPrefix}.imageUrl`] = imageUrl.error;
  const imageAlt = normalizeText(record.imageAlt, FRONT_PAGE_LIMITS.screenshots.imageAlt);
  if (imageAlt.error) errors[`${keyPrefix}.imageAlt`] = imageAlt.error;
  const captionTitle = normalizeText(record.captionTitle, FRONT_PAGE_LIMITS.screenshots.captionTitle);
  if (captionTitle.error) errors[`${keyPrefix}.captionTitle`] = captionTitle.error;
  const captionBody = normalizeText(record.captionBody, FRONT_PAGE_LIMITS.screenshots.captionBody);
  if (captionBody.error) errors[`${keyPrefix}.captionBody`] = captionBody.error;
  value.imageUrl = imageUrl.value;
  value.imageAlt = imageAlt.value;
  value.captionTitle = captionTitle.value;
  value.captionBody = captionBody.value;
  const imageWidth = optionalPositiveInt(record.imageWidth);
  const imageHeight = optionalPositiveInt(record.imageHeight);
  if (imageWidth !== undefined && imageHeight !== undefined) {
    value.imageWidth = imageWidth;
    value.imageHeight = imageHeight;
  }
  return { errors, value };
}

export function validateScreenshotsContent(input: unknown): SectionValidation<ScreenshotsContent> {
  const record = asRecord(input);
  if (!record) return fail("Screenshots content must be an object.");
  const fieldErrors: Record<string, string> = {};

  const eyebrow = normalizeText(record.eyebrow, FRONT_PAGE_LIMITS.screenshots.eyebrow);
  if (eyebrow.error) fieldErrors.eyebrow = eyebrow.error;
  const title = normalizeText(record.title, FRONT_PAGE_LIMITS.screenshots.title);
  if (title.error) fieldErrors.title = title.error;

  const editShot = validateScreenshotSlot(record.editShot, "editShot");
  Object.assign(fieldErrors, editShot.errors);
  const practiceShot = validateScreenshotSlot(record.practiceShot, "practiceShot");
  Object.assign(fieldErrors, practiceShot.errors);

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Fix the highlighted screenshots fields.", fieldErrors);
  }
  return {
    valid: true,
    data: {
      eyebrow: eyebrow.value,
      title: title.value,
      editShot: editShot.value,
      practiceShot: practiceShot.value,
    },
  };
}

export function validateTrustContent(input: unknown): SectionValidation<TrustContent> {
  const record = asRecord(input);
  if (!record) return fail("Trust content must be an object.");
  const fieldErrors: Record<string, string> = {};

  const title = normalizeText(record.title, FRONT_PAGE_LIMITS.trust.title);
  if (title.error) fieldErrors.title = title.error;

  const lines: [string, string, string] = ["", "", ""];
  if (!Array.isArray(record.lines) || record.lines.length !== FRONT_PAGE_LIMITS.trust.lines) {
    fieldErrors.lines = `Exactly ${FRONT_PAGE_LIMITS.trust.lines} lines are required.`;
  } else {
    record.lines.forEach((line, index) => {
      const normalized = normalizeText(line, FRONT_PAGE_LIMITS.trust.line);
      if (normalized.error) fieldErrors[`lines.${index}`] = normalized.error;
      lines[index] = normalized.value;
    });
  }

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Fix the highlighted trust fields.", fieldErrors);
  }
  return { valid: true, data: { title: title.value, lines } };
}

export function validateKbPromoContent(input: unknown): SectionValidation<KbPromoContent> {
  const record = asRecord(input);
  if (!record) return fail("Knowledge base promo content must be an object.");
  const fieldErrors: Record<string, string> = {};

  const title = normalizeText(record.title, FRONT_PAGE_LIMITS.kb_promo.title);
  if (title.error) fieldErrors.title = title.error;
  const body = normalizeText(record.body, FRONT_PAGE_LIMITS.kb_promo.body);
  if (body.error) fieldErrors.body = body.error;

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Fix the highlighted knowledge base promo fields.", fieldErrors);
  }
  return { valid: true, data: { title: title.value, body: body.value } };
}

export function validateSectionContent(
  key: FrontPageSectionKey,
  input: unknown,
): SectionValidation<FrontPageSectionData> {
  switch (key) {
    case "hero":
      return validateHeroContent(input);
    case "bento":
      return validateBentoContent(input);
    case "screenshots":
      return validateScreenshotsContent(input);
    case "trust":
      return validateTrustContent(input);
    case "kb_promo":
      return validateKbPromoContent(input);
    default:
      return fail(`Unknown front page section "${String(key)}".`);
  }
}
