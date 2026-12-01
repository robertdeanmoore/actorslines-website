import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalCode, MINT_ALPHABET } from "./code.ts";

const CANON = "AL-7K3M-9PQ2";

test("canonical input passes through unchanged", () => {
  assert.equal(canonicalCode(CANON), CANON);
});
test("lowercase is uppercased", () => {
  assert.equal(canonicalCode("al-7k3m-9pq2"), CANON);
});
test("hyphens optional", () => {
  assert.equal(canonicalCode("AL7K3M9PQ2"), CANON);
  assert.equal(canonicalCode("AL-7K3M9PQ2"), CANON);
});
test("surrounding and inner whitespace stripped", () => {
  assert.equal(canonicalCode("  AL-7K3M-9PQ2\n"), CANON);
  assert.equal(canonicalCode("AL 7K3M 9PQ2"), CANON);
});
test("wrong length rejected", () => {
  for (const bad of ["", "AL", "AL-7K3M-9PQ", "AL-7K3M-9PQ23", "7K3M9PQ2"]) assert.equal(canonicalCode(bad), null, bad);
});
test("wrong prefix rejected", () => {
  assert.equal(canonicalCode("XX-7K3M-9PQ2"), null);
});
test("forbidden letters I L O U rejected", () => {
  for (const ch of ["I", "L", "O", "U"]) assert.equal(canonicalCode(`AL-7K3${ch}-9PQ2`), null, ch);
});
test("non-alphanumeric rejected", () => {
  assert.equal(canonicalCode("AL-7K3!-9PQ2"), null);
});
test("canonical form matches mint format AL-XXXX-XXXX over the mint alphabet", () => {
  const re = new RegExp(`^AL-[${MINT_ALPHABET}]{4}-[${MINT_ALPHABET}]{4}$`);
  assert.match(canonicalCode("al7k3m9pq2")!, re);
  assert.equal(MINT_ALPHABET.length, 32);
  assert.equal(canonicalCode(`AL${MINT_ALPHABET.slice(0, 8)}`), "AL-0123-4567");
});
