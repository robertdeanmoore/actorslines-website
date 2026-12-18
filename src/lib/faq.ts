import { cloneFaqDefaults, type FaqCategory } from "../content/faqDefaults";
import { supabase, supabaseConfigured } from "./supabase";
import { validateFaqCategories } from "./faqValidation";

interface FaqCategoryRow {
  id: string;
  title: string;
  sort_order: number | null;
}

interface FaqItemRow {
  id: string;
  category_id: string;
  question: string;
  answer: string;
  sort_order: number | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isPersistedUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/** FAQ tree for /faq; falls back to defaults when unconfigured, on error or no categories. */
export async function fetchFaq(): Promise<FaqCategory[]> {
  if (!supabaseConfigured) return cloneFaqDefaults();

  const [catsResult, itemsResult] = await Promise.all([
    supabase
      .from("faq_categories")
      .select("id, title, sort_order")
      .order("sort_order", { ascending: true }),
    supabase
      .from("faq_items")
      .select("id, category_id, question, answer, sort_order")
      .order("sort_order", { ascending: true }),
  ]);

  if (catsResult.error || itemsResult.error) return cloneFaqDefaults();

  const catRows = (catsResult.data ?? []) as FaqCategoryRow[];
  if (catRows.length === 0) return cloneFaqDefaults();

  const itemRows = (itemsResult.data ?? []) as FaqItemRow[];
  const byCategory = new Map<string, FaqItemRow[]>();
  for (const row of itemRows) {
    const list = byCategory.get(row.category_id) ?? [];
    list.push(row);
    byCategory.set(row.category_id, list);
  }

  return catRows.map((cat) => ({
    id: cat.id,
    title: cat.title,
    sortOrder: cat.sort_order ?? 0,
    items: (byCategory.get(cat.id) ?? []).map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      question: row.question,
      answer: row.answer,
      sortOrder: row.sort_order ?? 0,
    })),
  }));
}

/**
 * Validates, then applies the draft to the DB in a safe order: upsert categories first (so
 * foreign keys exist), delete removed items, upsert items (category moves included), delete
 * removed categories, and re-fetch the saved tree.
 */
export async function saveFaq(
  nextCategories: FaqCategory[],
  originalCategories: FaqCategory[],
  userId: string,
): Promise<FaqCategory[]> {
  if (!userId) throw new Error("Admin session required.");
  const validated = validateFaqCategories(nextCategories);
  if (!validated.valid) throw new Error(validated.error);
  const categories = validated.data;

  const now = new Date().toISOString();
  const catIdMap = new Map<string, string>();
  const catRows = categories.map((cat) => {
    const id = isPersistedUuid(cat.id) ? cat.id : crypto.randomUUID();
    catIdMap.set(cat.id, id);
    return {
      id,
      title: cat.title,
      sort_order: cat.sortOrder,
      updated_at: now,
      updated_by: userId,
    };
  });

  if (catRows.length > 0) {
    const { error: catUpsertError } = await supabase
      .from("faq_categories")
      .upsert(catRows, { onConflict: "id" });
    if (catUpsertError) throw new Error(catUpsertError.message);
  }

  const nextItemIds = new Set<string>();
  const itemRows = categories.flatMap((cat) =>
    cat.items.map((item) => {
      const id = isPersistedUuid(item.id) ? item.id : crypto.randomUUID();
      nextItemIds.add(id);
      return {
        id,
        category_id: catIdMap.get(item.categoryId) ?? item.categoryId,
        question: item.question,
        answer: item.answer,
        sort_order: item.sortOrder,
        updated_at: now,
        updated_by: userId,
      };
    }),
  );

  const originalItemIds = originalCategories.flatMap((cat) =>
    cat.items.filter((item) => isPersistedUuid(item.id)).map((item) => item.id),
  );
  const deletedItemIds = originalItemIds.filter((id) => !nextItemIds.has(id));
  if (deletedItemIds.length > 0) {
    const { error } = await supabase.from("faq_items").delete().in("id", deletedItemIds);
    if (error) throw new Error(error.message);
  }

  if (itemRows.length > 0) {
    const { error } = await supabase.from("faq_items").upsert(itemRows, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }

  const nextCatIds = new Set(catRows.map((row) => row.id));
  const deletedCatIds = originalCategories
    .filter((cat) => isPersistedUuid(cat.id) && !nextCatIds.has(cat.id))
    .map((cat) => cat.id);
  if (deletedCatIds.length > 0) {
    const { error } = await supabase.from("faq_categories").delete().in("id", deletedCatIds);
    if (error) throw new Error(error.message);
  }

  return fetchFaq();
}
