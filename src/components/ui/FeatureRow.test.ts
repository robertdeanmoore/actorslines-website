import test from "node:test";
import assert from "node:assert/strict";
import { getBentoGridMode, getBentoTileLayout } from "./bentoLayout.ts";

test("getBentoTileLayout total === 1 (single centered hero)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 1), { hero: true, wide: true });
});

test("getBentoTileLayout total === 2 (two-col)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 2), { hero: false, wide: false });
  assert.deepStrictEqual(getBentoTileLayout(1, 2), { hero: false, wide: false });
});

test("getBentoTileLayout total === 3 (asymmetric: hero + 2x span 2)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 3), { hero: true, wide: false });
  assert.deepStrictEqual(getBentoTileLayout(1, 3), { hero: false, wide: false, span: 2 });
  assert.deepStrictEqual(getBentoTileLayout(2, 3), { hero: false, wide: false, span: 2 });
});

test("getBentoTileLayout total === 4 (two-col 2x2)", () => {
  for (let i = 0; i < 4; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 4), { hero: false, wide: false });
  }
});

test("getBentoTileLayout total === 5 (asymmetric: hero + 2x2 right)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 5), { hero: true, wide: false });
  for (let i = 1; i < 5; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 5), { hero: false, wide: false });
  }
});

test("getBentoTileLayout total === 6 (six-col: rows of 3)", () => {
  for (let i = 0; i < 6; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 6), { hero: false, wide: false, span: 2 });
  }
});

test("getBentoTileLayout total === 7 (rows of 3, then two 50/50 rows)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 7), { hero: false, wide: false, span: 2 });
  assert.deepStrictEqual(getBentoTileLayout(2, 7), { hero: false, wide: false, span: 2 });
  for (let i = 3; i < 7; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 7), { hero: false, wide: false, span: 3 });
  }
});

test("getBentoTileLayout total === 8 (rows of 3, then one 50/50 row)", () => {
  for (let i = 0; i < 6; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 8), { hero: false, wide: false, span: 2 });
  }
  assert.deepStrictEqual(getBentoTileLayout(6, 8), { hero: false, wide: false, span: 3 });
  assert.deepStrictEqual(getBentoTileLayout(7, 8), { hero: false, wide: false, span: 3 });
});

test("getBentoTileLayout total === 10 and 11 (two 50/50 rows / balanced + one)", () => {
  for (let i = 0; i < 6; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 10), { hero: false, wide: false, span: 2 });
  }
  for (let i = 6; i < 10; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 10), { hero: false, wide: false, span: 3 });
  }
  for (let i = 0; i < 9; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 11), { hero: false, wide: false, span: 2 });
  }
  assert.deepStrictEqual(getBentoTileLayout(9, 11), { hero: false, wide: false, span: 3 });
  assert.deepStrictEqual(getBentoTileLayout(10, 11), { hero: false, wide: false, span: 3 });
});

test("getBentoGridMode for counts 1..15", () => {
  const expected: Record<number, string> = {
    1: "single",
    2: "two-col",
    3: "asymmetric",
    4: "two-col",
    5: "asymmetric",
    6: "six-col",
    7: "six-col",
    8: "six-col",
    9: "six-col",
    10: "six-col",
    11: "six-col",
    12: "six-col",
    13: "six-col",
    14: "six-col",
    15: "six-col",
  };
  for (const [total, mode] of Object.entries(expected)) {
    assert.equal(getBentoGridMode(Number(total)), mode);
  }
});
