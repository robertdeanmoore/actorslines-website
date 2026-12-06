import test from "node:test";
import assert from "node:assert/strict";
import { getBentoTileLayout } from "./FeatureRow";

test("FeatureRow getBentoTileLayout", () => {
  test("total === 1", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 1), { hero: false, wide: true });
  });

  test("total === 2", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 2), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 2), { hero: false, wide: false, span: 2 });
  });

  test("total === 3", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 3), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 3), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(2, 3), { hero: false, wide: false, span: 2 });
  });

  test("total === 4", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 4), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 4), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 4), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 4), { hero: false, wide: false, span: 2 });
  });

  test("total === 5", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 5), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 5), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 5), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 5), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 5), { hero: false, wide: false });
  });

  test("total === 6", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 6), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 6), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 6), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 6), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 6), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(5, 6), { hero: false, wide: true });
  });

  test("total === 7", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 7), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 7), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 7), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 7), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 7), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 7), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(6, 7), { hero: false, wide: false });
  });

  test("total === 8", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 8), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 8), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 8), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 8), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 8), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 8), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(6, 8), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(7, 8), { hero: false, wide: false });
  });

  test("total === 9", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 9), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 9), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 9), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 9), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 9), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 9), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(6, 9), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(7, 9), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(8, 9), { hero: false, wide: false });
  });

  test("total === 10", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 10), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 10), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 10), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 10), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 10), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 10), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(6, 10), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(7, 10), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(8, 10), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(9, 10), { hero: false, wide: false });
  });

  test("total === 11", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 11), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 11), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 11), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 11), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 11), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 11), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(6, 11), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(7, 11), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(8, 11), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(9, 11), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(10, 11), { hero: false, wide: false });
  });

  test("total === 12", () => {
    assert.deepStrictEqual(getBentoTileLayout(0, 12), { hero: true, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(1, 12), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(2, 12), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(3, 12), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(4, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(5, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(6, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(7, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(8, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(9, 12), { hero: false, wide: false, span: 2 });
    assert.deepStrictEqual(getBentoTileLayout(10, 12), { hero: false, wide: false });
    assert.deepStrictEqual(getBentoTileLayout(11, 12), { hero: false, wide: true });
  });
});
