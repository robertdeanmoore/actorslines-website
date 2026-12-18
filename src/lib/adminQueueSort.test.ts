import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterQueueRequests,
  formatShortDate,
  nextSortState,
  requesterDisplay,
  sortQueueRequests,
  type QueueRowLike,
  type RequesterProfile,
} from "./adminQueueSort.ts";

const profiles = new Map<string, RequesterProfile>([
  ["u1", { id: "u1", display_name: "Ada Lovelace", email: "ada@example.com" }],
  ["u2", { id: "u2", display_name: null, email: "bo@example.com" }],
  ["u3", { id: "u3", display_name: "Cleo", email: "cleo@example.com" }],
]);

const rows: QueueRowLike[] = [
  { id: 3, author_id: "u3", kind: "support", title: "Crash on open", status: "reported", created_at: "2026-12-03T10:00:00Z" },
  { id: 1, author_id: "u1", kind: "enhancement", title: "Add dark mode", status: "submitted", created_at: "2026-12-01T10:00:00Z" },
  { id: 2, author_id: "u2", kind: "enhancement", title: "Better search", status: "implemented", created_at: "2026-12-02T10:00:00Z" },
];

const ids = (r: QueueRowLike[]) => r.map((x) => x.id);

test("requesterDisplay prefers display_name, then email, then a dash", () => {
  assert.equal(requesterDisplay(profiles.get("u1")), "Ada Lovelace");
  assert.equal(requesterDisplay(profiles.get("u2")), "bo@example.com");
  assert.equal(requesterDisplay({ id: "x", display_name: "   ", email: null }), "—");
  assert.equal(requesterDisplay(null), "—");
  assert.equal(requesterDisplay(undefined), "—");
});

test("formatShortDate renders a compact UTC date and falls back on garbage", () => {
  assert.equal(formatShortDate("2026-12-18T10:00:00Z"), "18 Dec 26");
  assert.equal(formatShortDate("2026-01-05T00:00:00Z"), "5 Jan 26");
  assert.equal(formatShortDate("not-a-date"), "not-a-date");
});

test("filterQueueRequests: empty query returns a shallow copy of every row", () => {
  const out = filterQueueRequests(rows, profiles, "   ");
  assert.deepEqual(ids(out), [3, 1, 2]);
  assert.notEqual(out, rows);
});

test("filterQueueRequests matches id with and without a leading #", () => {
  assert.deepEqual(ids(filterQueueRequests(rows, profiles, "#2")), [2]);
  assert.deepEqual(ids(filterQueueRequests(rows, profiles, "2")), [2]);
});

test("filterQueueRequests matches title case-insensitively", () => {
  assert.deepEqual(ids(filterQueueRequests(rows, profiles, "DARK")), [1]);
});

test("filterQueueRequests matches requester name and email", () => {
  assert.deepEqual(ids(filterQueueRequests(rows, profiles, "cleo")), [3]);
  assert.deepEqual(ids(filterQueueRequests(rows, profiles, "ada@example")), [1]);
});

test("filterQueueRequests returns nothing when there is no match", () => {
  assert.deepEqual(filterQueueRequests(rows, profiles, "zzz"), []);
});

test("sortQueueRequests default created_at desc, and asc", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "created_at", "desc")), [3, 2, 1]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "created_at", "asc")), [1, 2, 3]);
});

test("sortQueueRequests by id asc and desc", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "id", "asc")), [1, 2, 3]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "id", "desc")), [3, 2, 1]);
});

test("sortQueueRequests by title asc and desc", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "title", "asc")), [1, 2, 3]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "title", "desc")), [3, 2, 1]);
});

test("sortQueueRequests by kind asc and desc", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "kind", "asc")), [2, 1, 3]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "kind", "desc")), [3, 2, 1]);
});

test("sortQueueRequests by status asc and desc uses the label", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "status", "asc")), [3, 2, 1]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "status", "desc")), [1, 2, 3]);
});

test("sortQueueRequests by requester asc and desc", () => {
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "requester", "asc")), [1, 2, 3]);
  assert.deepEqual(ids(sortQueueRequests(rows, profiles, "requester", "desc")), [3, 2, 1]);
});

test("sortQueueRequests never mutates its input", () => {
  const before = ids(rows);
  sortQueueRequests(rows, profiles, "title", "asc");
  assert.deepEqual(ids(rows), before);
});

test("sortQueueRequests breaks ties by id descending", () => {
  const tied: QueueRowLike[] = [
    { id: 1, author_id: "u1", title: "Same", status: "submitted", created_at: "2026-12-01T10:00:00Z" },
    { id: 2, author_id: "u1", title: "Same", status: "submitted", created_at: "2026-12-01T10:00:00Z" },
  ];
  assert.deepEqual(ids(sortQueueRequests(tied, profiles, "title", "asc")), [2, 1]);
});

test("nextSortState flips direction on the same column", () => {
  assert.deepEqual(nextSortState("title", "asc", "title"), { key: "title", dir: "desc" });
  assert.deepEqual(nextSortState("title", "desc", "title"), { key: "title", dir: "asc" });
});

test("nextSortState defaults date and id to desc, text columns to asc", () => {
  assert.deepEqual(nextSortState("title", "asc", "created_at"), { key: "created_at", dir: "desc" });
  assert.deepEqual(nextSortState("title", "asc", "id"), { key: "id", dir: "desc" });
  assert.deepEqual(nextSortState("created_at", "desc", "requester"), { key: "requester", dir: "asc" });
  assert.deepEqual(nextSortState("created_at", "desc", "status"), { key: "status", dir: "asc" });
});
