import assert from "node:assert/strict";
import test from "node:test";
import {
  bucketLetter,
  filterPlays,
  groupPlaysByLetter,
  sortPlays,
  sortTitle,
  type ClassicPlay,
} from "./classicsSort.ts";

test("sortTitle strips leading articles case-insensitively", () => {
  assert.equal(sortTitle("The Tempest"), "Tempest");
  assert.equal(sortTitle("the Tempest"), "Tempest");
  assert.equal(sortTitle("THE Tempest"), "Tempest");
  assert.equal(sortTitle("A Doll's House"), "Doll's House");
  assert.equal(sortTitle("a Doll's House"), "Doll's House");
  assert.equal(sortTitle("An Enemy of the People"), "Enemy of the People");
  assert.equal(sortTitle("AN Enemy of the People"), "Enemy of the People");
});

test("sortTitle preserves words that merely start with an article", () => {
  assert.equal(sortTitle("Antony and Cleopatra"), "Antony and Cleopatra");
  assert.equal(sortTitle("All's Well That Ends Well"), "All's Well That Ends Well");
  assert.equal(sortTitle("There Will Be Time"), "There Will Be Time");
});

test("sortTitle trims surrounding whitespace", () => {
  assert.equal(sortTitle("  Macbeth  "), "Macbeth");
});

test("bucketLetter maps the first significant letter, else #", () => {
  assert.equal(bucketLetter("A Doll's House"), "D");
  assert.equal(bucketLetter("The Importance of Being Earnest"), "I");
  assert.equal(bucketLetter("Macbeth"), "M");
  assert.equal(bucketLetter("12th Night"), "#");
});

test("sortPlays sorts by sortTitle and does not mutate its input", () => {
  const input = [{ title: "The Tempest" }, { title: "A Doll's House" }, { title: "Macbeth" }];
  const snapshot = input.map((play) => ({ ...play }));

  const sorted = sortPlays(input);

  assert.deepEqual(sorted.map((play) => play.title), ["A Doll's House", "Macbeth", "The Tempest"]);
  assert.deepEqual(input, snapshot);
  assert.notEqual(sorted, input);
});

test("groupPlaysByLetter puts # first, omits empty letters, keeps sorted order", () => {
  const groups = groupPlaysByLetter([
    { title: "The Tempest" },
    { title: "Macbeth" },
    { title: "12th Night" },
    { title: "A Doll's House" },
  ]);

  assert.deepEqual(groups.map((group) => group.letter), ["#", "D", "M", "T"]);
  assert.deepEqual(groups[0].plays.map((play) => play.title), ["12th Night"]);
  assert.deepEqual(groups[1].plays.map((play) => play.title), ["A Doll's House"]);
  assert.deepEqual(groups[2].plays.map((play) => play.title), ["Macbeth"]);
  assert.deepEqual(groups[3].plays.map((play) => play.title), ["The Tempest"]);
});

test("groupPlaysByLetter sorts within a letter", () => {
  const groups = groupPlaysByLetter([
    { title: "The Tempest" },
    { title: "Twelfth Night" },
    { title: "Titus Andronicus" },
  ]);

  assert.deepEqual(groups, [
    {
      letter: "T",
      plays: [{ title: "The Tempest" }, { title: "Titus Andronicus" }, { title: "Twelfth Night" }],
    },
  ]);
});

function play(over: Partial<ClassicPlay> & { title: string }): ClassicPlay {
  return { id: over.title, author: "Unknown", ...over };
}

const CATALOGUE: ClassicPlay[] = [
  play({
    id: "macbeth",
    title: "Macbeth",
    author: "William Shakespeare",
    genre: "Tragedy",
    era: "Jacobean",
    blurb: "A thane rises.",
    year: 1606,
  }),
  play({
    id: "tempest",
    title: "The Tempest",
    author: "William Shakespeare",
    genre: "Romance",
    era: "Jacobean",
    blurb: "An island.",
    year: 1611,
  }),
];

test("filterPlays matches title case-insensitively", () => {
  assert.deepEqual(filterPlays(CATALOGUE, "MACBETH").map((p) => p.id), ["macbeth"]);
});

test("filterPlays matches author, genre, era, blurb and year", () => {
  assert.deepEqual(filterPlays(CATALOGUE, "shakespeare").map((p) => p.id), ["macbeth", "tempest"]);
  assert.deepEqual(filterPlays(CATALOGUE, "romance").map((p) => p.id), ["tempest"]);
  assert.deepEqual(filterPlays(CATALOGUE, "jacobean").map((p) => p.id), ["macbeth", "tempest"]);
  assert.deepEqual(filterPlays(CATALOGUE, "island").map((p) => p.id), ["tempest"]);
  assert.deepEqual(filterPlays(CATALOGUE, "1606").map((p) => p.id), ["macbeth"]);
});

test("filterPlays returns all plays on an empty or whitespace query", () => {
  assert.equal(filterPlays(CATALOGUE, "").length, CATALOGUE.length);
  assert.equal(filterPlays(CATALOGUE, "   ").length, CATALOGUE.length);
});
