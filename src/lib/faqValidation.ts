import type { FaqCategory } from "../content/faqDefaults";

export const FAQ_LIMITS = {
  maxCategories: 30,
  categoryTitleMax: 120,
  questionMax: 300,
  answerMax: 4000,
  maxItemsTotal: 200,
} as const;

export function canDeleteFaqCategory(category: FaqCategory): {
  allowed: boolean;
  reason?: string;
} {
  if (category.items.length > 0) {
    return {
      allowed: false,
      reason: "Move or delete all questions in this section before deleting it.",
    };
  }
  return { allowed: true };
}

export type FaqValidationResult =
  | { valid: true; data: FaqCategory[] }
  | { valid: false; error: string };

/**
 * Normalises and validates the FAQ tree: trims fields, re-assigns contiguous sortOrder on
 * categories and items, and points every item's categoryId at its parent.
 */
export function validateFaqCategories(categories: FaqCategory[]): FaqValidationResult {
  if (categories.length > FAQ_LIMITS.maxCategories) {
    return {
      valid: false,
      error: `Use ${FAQ_LIMITS.maxCategories} sections or fewer.`,
    };
  }

  const totalItems = categories.reduce((sum, cat) => sum + cat.items.length, 0);
  if (totalItems > FAQ_LIMITS.maxItemsTotal) {
    return {
      valid: false,
      error: `Use ${FAQ_LIMITS.maxItemsTotal} questions or fewer across all sections.`,
    };
  }

  const data: FaqCategory[] = [];
  for (const [catIndex, category] of categories.entries()) {
    const title = category.title.trim();
    if (title.length === 0) {
      return { valid: false, error: "Every section needs a title." };
    }
    if (title.length > FAQ_LIMITS.categoryTitleMax) {
      return {
        valid: false,
        error: `Keep section titles to ${FAQ_LIMITS.categoryTitleMax} characters or fewer.`,
      };
    }

    const items = [];
    for (const [itemIndex, item] of category.items.entries()) {
      const question = item.question.trim();
      const answer = item.answer.trim();
      if (question.length === 0) {
        return { valid: false, error: `Every question in "${title}" needs a question line.` };
      }
      if (question.length > FAQ_LIMITS.questionMax) {
        return {
          valid: false,
          error: `Keep questions to ${FAQ_LIMITS.questionMax} characters or fewer (section "${title}").`,
        };
      }
      if (answer.length === 0) {
        return { valid: false, error: `Every question in "${title}" needs an answer.` };
      }
      if (answer.length > FAQ_LIMITS.answerMax) {
        return {
          valid: false,
          error: `Keep answers to ${FAQ_LIMITS.answerMax} characters or fewer (section "${title}").`,
        };
      }
      items.push({ ...item, question, answer, categoryId: category.id, sortOrder: itemIndex });
    }

    data.push({ ...category, title, sortOrder: catIndex, items });
  }

  return { valid: true, data };
}
