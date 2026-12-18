import { cloneFeaturesDefaults, type FeatureItem } from "../content/featuresDefaults";
import { supabase, supabaseConfigured } from "./supabase";
import { validateFeaturesList } from "./featuresValidation";

interface FeatureRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  bullets: string[] | null;
  note: string | null;
  show_on_front_page: boolean | null;
  sort_order: number | null;
}

const FEATURE_COLUMNS =
  "id, slug, title, description, bullets, note, show_on_front_page, sort_order";

function mapRow(row: FeatureRow): FeatureItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    bullets: Array.isArray(row.bullets) ? row.bullets : [],
    note: row.note,
    showOnFrontPage: Boolean(row.show_on_front_page),
    sortOrder: row.sort_order ?? 0,
  };
}

/** All features for /features; falls back to defaults when unconfigured, on error or empty. */
export async function fetchFeatures(): Promise<FeatureItem[]> {
  if (!supabaseConfigured) return cloneFeaturesDefaults();
  const { data, error } = await supabase
    .from("features")
    .select(FEATURE_COLUMNS)
    .order("sort_order", { ascending: true });
  if (error) return cloneFeaturesDefaults();
  const rows = (data ?? []) as FeatureRow[];
  if (rows.length === 0) return cloneFeaturesDefaults();
  return rows.map(mapRow);
}

/**
 * Front-page features for /: unlike fetchFeatures, a successful query with zero ticked rows
 * returns [] so the front-page section hides completely. Only a DB error falls back.
 */
export async function fetchFrontPageFeatures(): Promise<FeatureItem[]> {
  const fallback = () => cloneFeaturesDefaults().filter((f) => f.showOnFrontPage);
  if (!supabaseConfigured) return fallback();
  const { data, error } = await supabase
    .from("features")
    .select(FEATURE_COLUMNS)
    .eq("show_on_front_page", true)
    .order("sort_order", { ascending: true });
  if (error) return fallback();
  return ((data ?? []) as FeatureRow[]).map(mapRow);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPersistedUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/** Validates, deletes removed rows, upserts the rest, then re-fetches the saved list. */
export async function saveFeatures(
  nextItems: FeatureItem[],
  originalItems: FeatureItem[],
  userId: string,
): Promise<FeatureItem[]> {
  if (!userId) throw new Error("Admin session required.");
  const validated = validateFeaturesList(nextItems);
  if (!validated.valid) throw new Error(validated.error);
  const items = validated.data;

  const nextIds = new Set(items.map((item) => item.id));
  const deletedIds = originalItems
    .filter((item) => !nextIds.has(item.id) && isPersistedUuid(item.id))
    .map((item) => item.id);
  if (deletedIds.length > 0) {
    const { error } = await supabase.from("features").delete().in("id", deletedIds);
    if (error) throw new Error(error.message);
  }

  const now = new Date().toISOString();
  const rows = items.map((item) => ({
    id: isPersistedUuid(item.id) ? item.id : crypto.randomUUID(),
    slug: item.slug,
    title: item.title,
    description: item.description,
    bullets: item.bullets,
    note: item.note,
    show_on_front_page: item.showOnFrontPage,
    sort_order: item.sortOrder,
    updated_at: now,
    updated_by: userId,
  }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from("features")
      .upsert(rows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }

  return fetchFeatures();
}
