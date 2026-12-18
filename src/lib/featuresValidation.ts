import type { FeatureItem } from "../content/featuresDefaults";

export const FEATURE_LIMITS = {
  maxFeatures: 50,
  titleMax: 120,
  descriptionMax: 600,
  maxBullets: 20,
  bulletMax: 300,
  noteMax: 300,
  slugMax: 100,
} as const;

const SLUG_FALLBACK = "feature";

/** Lowercases, dashes non-alphanumerics, and appends -2, -3, ... until unique. */
export function slugifyFeatureTitle(title: string, existingSlugs: Iterable<string>): string {
  const taken = new Set(existingSlugs);
  const maxBase = FEATURE_LIMITS.slugMax - 5;
  let base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxBase)
      .replace(/-+$/g, "") || SLUG_FALLBACK;

  let candidate = base;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

export type FeaturesValidationResult =
  | { valid: true; data: FeatureItem[] }
  | { valid: false; error: string; itemErrors: Record<string, string> };

/**
 * Normalises and validates a features list: trims fields, drops blank bullets, auto-generates
 * missing slugs, and re-assigns contiguous sortOrder.
 */
export function validateFeaturesList(items: FeatureItem[]): FeaturesValidationResult {
  if (items.length > FEATURE_LIMITS.maxFeatures) {
    return {
      valid: false,
      error: `Use ${FEATURE_LIMITS.maxFeatures} features or fewer.`,
      itemErrors: {},
    };
  }

  const itemErrors: Record<string, string> = {};
  const usedSlugs = new Set<string>();
  const data: FeatureItem[] = [];

  items.forEach((item, index) => {
    const errors: string[] = [];
    const title = item.title.trim();
    const description = item.description.trim();
    const note = item.note?.trim() ? item.note.trim() : null;
    const bullets = item.bullets.map((b) => b.trim()).filter((b) => b.length > 0);

    if (title.length === 0) {
      errors.push("Enter a heading.");
    } else if (title.length > FEATURE_LIMITS.titleMax) {
      errors.push(`Keep the heading to ${FEATURE_LIMITS.titleMax} characters or fewer.`);
    }

    if (description.length === 0) {
      errors.push("Enter a short description.");
    } else if (description.length > FEATURE_LIMITS.descriptionMax) {
      errors.push(`Keep the description to ${FEATURE_LIMITS.descriptionMax} characters or fewer.`);
    }

    if (bullets.length > FEATURE_LIMITS.maxBullets) {
      errors.push(`Use ${FEATURE_LIMITS.maxBullets} bullets or fewer.`);
    }
    const tooLong = bullets.find((b) => b.length > FEATURE_LIMITS.bulletMax);
    if (tooLong) {
      errors.push(`Keep each bullet to ${FEATURE_LIMITS.bulletMax} characters or fewer.`);
    }

    if (note && note.length > FEATURE_LIMITS.noteMax) {
      errors.push(`Keep the note to ${FEATURE_LIMITS.noteMax} characters or fewer.`);
    }

    let slug = item.slug.trim();
    if (slug.length === 0) {
      slug = slugifyFeatureTitle(title || SLUG_FALLBACK, usedSlugs);
    } else if (usedSlugs.has(slug)) {
      slug = slugifyFeatureTitle(slug, usedSlugs);
    }
    usedSlugs.add(slug);

    if (errors.length > 0) {
      itemErrors[item.id] = errors.join(" ");
      return;
    }

    data.push({
      ...item,
      slug,
      title,
      description,
      bullets,
      note,
      sortOrder: index,
    });
  });

  if (Object.keys(itemErrors).length > 0) {
    const firstId = items.find((item) => itemErrors[item.id])?.id ?? "";
    return {
      valid: false,
      error: itemErrors[firstId] ?? "Fix the highlighted features.",
      itemErrors,
    };
  }

  return { valid: true, data };
}
