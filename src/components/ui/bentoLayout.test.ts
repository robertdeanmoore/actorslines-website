import test from "node:test";
import assert from "node:assert/strict";
import { getBentoGridMode, getBentoTileLayout } from "./bentoLayout.ts";

test("getBentoGridMode picks the right template for every count", () => {
  assert.equal(getBentoGridMode(1), "single");
  assert.equal(getBentoGridMode(2), "two-col");
  assert.equal(getBentoGridMode(3), "asymmetric");
  assert.equal(getBentoGridMode(4), "two-col");
  assert.equal(getBentoGridMode(5), "asymmetric");
  assert.equal(getBentoGridMode(6), "six-col");
  assert.equal(getBentoGridMode(8), "six-col");
  assert.equal(getBentoGridMode(11), "six-col");
  assert.equal(getBentoGridMode(15), "six-col");
});

/** Greedy 6-column packing: returns each visual row as a list of spans, or null on an orphan. */
function packRows(total: number): number[][] | null {
  const rows: number[][] = [];
  let current: number[] = [];
  for (let i = 0; i < total; i++) {
    const layout = getBentoTileLayout(i, total);
    const span = layout.span ?? (layout.wide ? 6 : 2);
    if (current.length > 0 && current.reduce((a, b) => a + b, 0) + span > 6) {
      if (current.reduce((a, b) => a + b, 0) !== 6) return null;
      rows.push(current);
      current = [];
    }
    current.push(span);
  }
  if (current.length > 0) {
    if (current.reduce((a, b) => a + b, 0) !== 6) return null;
    rows.push(current);
  }
  return rows;
}

test("counts 1..15 map to an orphan-free grid mode", () => {
  for (let total = 1; total <= 15; total++) {
    const mode = getBentoGridMode(total);
    if (total <= 1) assert.equal(mode, "single");
    else if (total === 2 || total === 4) assert.equal(mode, "two-col");
    else if (total === 3 || total === 5) assert.equal(mode, "asymmetric");
    else assert.equal(mode, "six-col");
  }
});

test("six-col counts 6..15 pack into full rows of 6 columns (zero orphans)", () => {
  for (let total = 6; total <= 15; total++) {
    const rows = packRows(total);
    assert.ok(rows !== null, `total ${total} produced an orphan row`);
    const placed = rows?.reduce((sum, row) => sum + row.length, 0) ?? 0;
    assert.equal(placed, total, `total ${total} did not place every tile`);
  }
});

test("exact row shapes for representative counts", () => {
  assert.deepStrictEqual(packRows(6), [[2, 2, 2], [2, 2, 2]]);
  assert.deepStrictEqual(packRows(7), [[2, 2, 2], [3, 3], [3, 3]]);
  assert.deepStrictEqual(packRows(8), [[2, 2, 2], [2, 2, 2], [3, 3]]);
  assert.deepStrictEqual(packRows(9), [[2, 2, 2], [2, 2, 2], [2, 2, 2]]);
  assert.deepStrictEqual(packRows(10), [[2, 2, 2], [2, 2, 2], [3, 3], [3, 3]]);
  assert.deepStrictEqual(packRows(11), [[2, 2, 2], [2, 2, 2], [2, 2, 2], [3, 3]]);
});

test("total === 1: single centered hero card", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 1), { hero: true, wide: true });
});

test("total === 2 and 4: plain two-column tiles", () => {
  for (const total of [2, 4]) {
    for (let i = 0; i < total; i++) {
      assert.deepStrictEqual(getBentoTileLayout(i, total), { hero: false, wide: false });
    }
  }
});

test("total === 3: hero left, two stacked span-2 right", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 3), { hero: true, wide: false });
  assert.deepStrictEqual(getBentoTileLayout(1, 3), { hero: false, wide: false, span: 2 });
  assert.deepStrictEqual(getBentoTileLayout(2, 3), { hero: false, wide: false, span: 2 });
});

test("total === 5: hero left, 2x2 right (no spans)", () => {
  assert.deepStrictEqual(getBentoTileLayout(0, 5), { hero: true, wide: false });
  for (let i = 1; i < 5; i++) {
    assert.deepStrictEqual(getBentoTileLayout(i, 5), { hero: false, wide: false });
  }
});

test("total >= 6: no hero tiles", () => {
  for (let total = 6; total <= 15; total++) {
    for (let i = 0; i < total; i++) {
      assert.equal(getBentoTileLayout(i, total).hero, false, `total ${total} tile ${i}`);
      assert.equal(getBentoTileLayout(i, total).wide, false, `total ${total} tile ${i}`);
    }
  }
});
