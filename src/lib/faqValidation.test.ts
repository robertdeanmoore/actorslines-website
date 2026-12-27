import test from "node:test";
import assert from "node:assert/strict";
import {
  FAQ_LIMITS,
  canDeleteFaqCategory,
  validateFaqCategories,
} from "./faqValidation.ts";
import { cloneFaqDefaults, type FaqCategory } from "../content/faqDefaults.ts";

function makeCategory(overrides: Partial<FaqCategory> = {}): FaqCategory {
  return {
    id: "cat-1",
    title: "Section",
    sortOrder: 0,
    items: [],
    ...overrides,
  };
}

test("FAQ_LIMITS shape", () => {
  assert.equal(FAQ_LIMITS.maxCategories, 30);
  assert.equal(FAQ_LIMITS.maxItemsTotal, 200);
  assert.equal(FAQ_LIMITS.questionMax, 300);
  assert.equal(FAQ_LIMITS.answerMax, 4000);
  assert.equal(FAQ_LIMITS.categoryTitleMax, 120);
});

test("canDeleteFaqCategory: blocked while questions remain", () => {
  const cat = makeCategory({ items: [{ id: "i", categoryId: "cat-1", question: "Q", answer: "A", sortOrder: 0 }] });
  const result = canDeleteFaqCategory(cat);
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "Move or delete all questions in this section before deleting it.");
  assert.deepStrictEqual(canDeleteFaqCategory(makeCategory()), { allowed: true });
});

test("validateFaqCategories: limits enforced", () => {
  const cats = Array.from({ length: 31 }, (_, i) => makeCategory({ id: `c${i}`, title: `S${i}` }));
  const result = validateFaqCategories(cats);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /30 sections or fewer/);

  const items = Array.from({ length: 201 }, (_, i) => ({
    id: `i${i}`,
    categoryId: "cat-1",
    question: `Q${i}`,
    answer: "A",
    sortOrder: i,
  }));
  const result2 = validateFaqCategories([makeCategory({ items })]);
  assert.equal(result2.valid, false);
  if (!result2.valid) assert.match(result2.error, /200 questions or fewer/);
});

test("validateFaqCategories: blank title rejected", () => {
  const result = validateFaqCategories([makeCategory({ title: "   " })]);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /needs a title/);
});

test("validateFaqCategories: blank question and answer rejected", () => {
  const result = validateFaqCategories([
    makeCategory({
      items: [
        { id: "a", categoryId: "cat-1", question: "  ", answer: "A", sortOrder: 0 },
        { id: "b", categoryId: "cat-1", question: "Q", answer: "", sortOrder: 1 },
      ],
    }),
  ]);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /question line/);
});

test("validateFaqCategories: over-limit question and answer rejected", () => {
  const result = validateFaqCategories([
    makeCategory({
      items: [{ id: "a", categoryId: "cat-1", question: "q".repeat(301), answer: "a".repeat(4001), sortOrder: 0 }],
    }),
  ]);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /300 characters or fewer/);
});

test("validateFaqCategories: trims, normalises sortOrder and categoryId", () => {
  const result = validateFaqCategories([
    makeCategory({
      title: "  Data  ",
      sortOrder: 5,
      items: [
        { id: "a", categoryId: "wrong", question: " Q1 ", answer: " A1 ", sortOrder: 9 },
        { id: "b", categoryId: "wrong", question: "Q2", answer: "A2", sortOrder: 4 },
      ],
    }),
    makeCategory({ id: "cat-2", title: "Other", sortOrder: 1 }),
  ]);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.deepStrictEqual(
      result.data.map((c) => c.sortOrder),
      [0, 1],
    );
    assert.equal(result.data[0].title, "Data");
    assert.deepStrictEqual(
      result.data[0].items.map((i) => i.categoryId),
      ["cat-1", "cat-1"],
    );
    assert.deepStrictEqual(
      result.data[0].items.map((i) => i.sortOrder),
      [0, 1],
    );
    assert.equal(result.data[0].items[0].question, "Q1");
    assert.equal(result.data[0].items[0].answer, "A1");
  }
});

test("validateFaqCategories: passes the shipped defaults", () => {
  const result = validateFaqCategories(cloneFaqDefaults());
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.length, 4);
    const total = result.data.reduce((sum, c) => sum + c.items.length, 0);
    assert.equal(total, 21);
  }
});
