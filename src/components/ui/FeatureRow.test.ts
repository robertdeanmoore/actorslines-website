import test from "node:test";
import assert from "node:assert/strict";
import { getBentoTileLayout } from "./bentoLayout.ts";

test("getBentoTileLayout total === 1 (wide)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 1), { hero: false, wide: true });
});

test("getBentoTileLayout total === 2 (col 1 + span 2)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 2), { hero: false, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(1, 2), { hero: false, wide: false, span: 2 });
});

test("getBentoTileLayout total === 3 (hero + 2x span 2)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 3), { hero: true, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(1, 3), { hero: false, wide: false, span: 2 });
  assert.deepStrictEqual(getBentoTileLayout(2, 3), { hero: false, wide: false, span: 2 });
});

test("getBentoTileLayout total === 4 (hero + span 2 on 4th)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 4), { hero: true, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(1, 4), { hero: false, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(2, 4), { hero: false, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(3, 4), { hero: false, wide: false, span: 2 });
});

test("getBentoTileLayout total === 5 (balanced)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 5), { hero: true, wide: false, span: undefined });
  for (let i = 1; i < 5; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 5), { hero: false, wide: false, span: undefined });
  }
});

test("getBentoTileLayout total === 6 (rem 1 -> last wide)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 6), { hero: true, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(4, 6), { hero: false, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(5, 6), { hero: false, wide: true, span: undefined });
});

test("getBentoTileLayout total === 7 (rem 2 -> last span 2)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 7), { hero: true, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(5, 7), { hero: false, wide: false, span: undefined });
  assert.deepStrictEqual(getBentoTileLayout(6, 7), { hero: false, wide: false, span: 2 });
});

test("getBentoTileLayout total === 8..12", () => {
  // 8: rem=0 balanced
  assert.deepStrictEqual(getBentoTileLayout(7, 8), { hero: false, wide: false, span: undefined });
  // 9: rem=1 last wide
  assert.deepStrictEqual(getBentoTileLayout(8, 9), { hero: false, wide: true, span: undefined });
  // 10: rem=2 last span 2
  assert.deepStrictEqual(getBentoTileLayout(9, 10), { hero: false, wide: false, span: 2 });
  // 11: rem=0 balanced
  assert.deepStrictEqual(getBentoTileLayout(10, 11), { hero: false, wide: false, span: undefined });
  // 12: rem=1 last wide
  assert.deepStrictEqual(getBentoTileLayout(11, 12), { hero: false, wide: true, span: undefined });
});
