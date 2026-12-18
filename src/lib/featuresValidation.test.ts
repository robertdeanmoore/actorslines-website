import test from "node:test";
import assert from "node:assert/strict";
import {
  FEATURE_LIMITS,
  slugifyFeatureTitle,
  validateFeaturesList,
} from "./featuresValidation.ts";
import { cloneFeaturesDefaults, type FeatureItem } from "../content/featuresDefaults.ts";

function makeItem(overrides: Partial<FeatureItem> = {}): FeatureItem {
  return {
    id: overrides.id ?? "test-item",
    slug: "",
    title: "A new feature",
    description: "What it does.",
    bullets: [],
    note: null,
    showOnFrontPage: false,
    sortOrder: 0,
    ...overrides,
  };
}

test("FEATURE_LIMITS shape", () => {
  assert.equal(FEATURE_LIMITS.maxFeatures, 50);
  assert.equal(FEATURE_LIMITS.maxBullets, 20);
  assert.equal(FEATURE_LIMITS.titleMax, 120);
  assert.equal(FEATURE_LIMITS.descriptionMax, 600);
  assert.equal(FEATURE_LIMITS.bulletMax, 300);
  assert.equal(FEATURE_LIMITS.noteMax, 300);
  assert.equal(FEATURE_LIMITS.slugMax, 100);
});

test("slugifyFeatureTitle: normalises and dedupes", () => {
  assert.equal(slugifyFeatureTitle("Hello World!", []), "hello-world");
  assert.equal(slugifyFeatureTitle("  --  --  ", []), "feature");
  assert.equal(
    slugifyFeatureTitle("Same title", ["same-title"]),
    "same-title-2",
  );
  assert.equal(
    slugifyFeatureTitle("Same title", ["same-title", "same-title-2"]),
    "same-title-3",
  );
  const long = "x".repeat(200);
  assert.ok(slugifyFeatureTitle(long, []).length <= FEATURE_LIMITS.slugMax);
});

test("validateFeaturesList: rejects more than 50 features", () => {
  const items = Array.from({ length: 51 }, (_, i) => makeItem({ id: `i${i}`, title: `F${i}` }));
  const result = validateFeaturesList(items);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.error, /50 features or fewer/);
});

test("validateFeaturesList: blank fields rejected with item errors", () => {
  const result = validateFeaturesList([
    makeItem({ id: "a", title: "  ", description: "ok" }),
    makeItem({ id: "b", title: "ok", description: "   " }),
  ]);
  assert.equal(result.valid, false);
  if (!result.valid) {
    assert.match(result.itemErrors["a"], /heading/);
    assert.match(result.itemErrors["b"], /description/);
  }
});

test("validateFeaturesList: over-limit fields rejected", () => {
  const result = validateFeaturesList([
    makeItem({
      title: "t".repeat(121),
      description: "d".repeat(601),
      bullets: ["b".repeat(301)],
      note: "n".repeat(301),
    }),
  ]);
  assert.equal(result.valid, false);
  if (!result.valid) {
    const err = result.itemErrors["test-item"];
    assert.match(err, /120 characters/);
    assert.match(err, /600 characters/);
    assert.match(err, /300 characters/);
  }
});

test("validateFeaturesList: more than 20 bullets rejected", () => {
  const bullets = Array.from({ length: 21 }, (_, i) => `b${i}`);
  const result = validateFeaturesList([makeItem({ bullets })]);
  assert.equal(result.valid, false);
  if (!result.valid) assert.match(result.itemErrors["test-item"], /20 bullets or fewer/);
});

test("validateFeaturesList: drops blank bullets, trims, nulls empty note", () => {
  const result = validateFeaturesList([
    makeItem({ title: " T ", description: " D ", bullets: [" one ", "  ", " two "], note: "  " }),
  ]);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.deepStrictEqual(result.data[0].bullets, ["one", "two"]);
    assert.equal(result.data[0].note, null);
    assert.equal(result.data[0].title, "T");
    assert.equal(result.data[0].description, "D");
  }
});

test("validateFeaturesList: slug generated when blank, unique overall", () => {
  const result = validateFeaturesList([
    makeItem({ id: "a", title: "Same title" }),
    makeItem({ id: "b", title: "Same title" }),
    makeItem({ id: "c", title: "Same title" }),
  ]);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.deepStrictEqual(
      result.data.map((f) => f.slug),
      ["same-title", "same-title-2", "same-title-3"],
    );
  }
});

test("validateFeaturesList: sortOrder re-assigned contiguously", () => {
  const result = validateFeaturesList([
    makeItem({ id: "a", sortOrder: 7 }),
    makeItem({ id: "b", sortOrder: 99 }),
  ]);
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.deepStrictEqual(
      result.data.map((f) => f.sortOrder),
      [0, 1],
    );
  }
});

test("validateFeaturesList: passes the shipped defaults", () => {
  const result = validateFeaturesList(cloneFeaturesDefaults());
  assert.equal(result.valid, true);
  if (result.valid) {
    assert.equal(result.data.length, 11);
    assert.deepStrictEqual(
      result.data.map((f) => f.sortOrder),
      Array.from({ length: 11 }, (_, i) => i),
    );
  }
});
