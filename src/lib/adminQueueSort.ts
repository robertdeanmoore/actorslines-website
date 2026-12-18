import { STATUS_LABELS, type RequestKind, type RequestStatus } from "./types.ts";

export interface RequesterProfile {
  id: string;
  display_name: string | null;
  email: string | null;
}

/** The subset of a request row the queue helpers need. Deliberately structural, no React/DOM. */
export interface QueueRowLike {
  id: number;
  author_id: string;
  kind?: RequestKind | null;
  title: string;
  status: RequestStatus;
  created_at: string;
}

export type QueueSortKey = "id" | "kind" | "title" | "requester" | "status" | "created_at";
export type SortDirection = "asc" | "desc";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The name to show for a requester: display_name, else email, else an em dash. */
export function requesterDisplay(profile?: RequesterProfile | null): string {
  return profile?.display_name?.trim() || profile?.email?.trim() || "—";
}

/** "18 Dec 26" (UTC, so the value does not shift with the viewer's timezone). Falls back to the raw input. */
export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const month = MONTHS[d.getUTCMonth()];
  const year = String(d.getUTCFullYear() % 100).padStart(2, "0");
  return `${d.getUTCDate()} ${month} ${year}`;
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

/** Case-insensitive substring match over #id, title, requester name and requester email. */
export function filterQueueRequests<T extends QueueRowLike>(
  rows: readonly T[],
  profiles: ReadonlyMap<string, RequesterProfile>,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows.slice();
  const idQuery = q.startsWith("#") ? q.slice(1) : q;
  return rows.filter((row) => {
    const profile = profiles.get(row.author_id);
    const name = profile?.display_name?.toLowerCase() ?? "";
    const email = profile?.email?.toLowerCase() ?? "";
    return (
      String(row.id).includes(idQuery) ||
      row.title.toLowerCase().includes(q) ||
      name.includes(q) ||
      email.includes(q)
    );
  });
}

/**
 * Pure sort (never mutates the input) by the requested column, then id descending as a
 * deterministic tie-break.
 */
export function sortQueueRequests<T extends QueueRowLike>(
  rows: readonly T[],
  profiles: ReadonlyMap<string, RequesterProfile>,
  key: QueueSortKey,
  dir: SortDirection,
): T[] {
  const factor = dir === "asc" ? 1 : -1;
  const compare = (a: T, b: T): number => {
    let cmp = 0;
    switch (key) {
      case "id":
        cmp = a.id - b.id;
        break;
      case "kind":
        cmp = compareStrings(a.kind ?? "enhancement", b.kind ?? "enhancement");
        break;
      case "title":
        cmp = compareStrings(a.title, b.title);
        break;
      case "requester":
        cmp = compareStrings(
          requesterDisplay(profiles.get(a.author_id)),
          requesterDisplay(profiles.get(b.author_id)),
        );
        break;
      case "status":
        cmp = compareStrings(STATUS_LABELS[a.status] ?? a.status, STATUS_LABELS[b.status] ?? b.status);
        break;
      case "created_at":
        cmp = Date.parse(a.created_at) - Date.parse(b.created_at);
        break;
    }
    if (cmp !== 0) return cmp * factor;
    return b.id - a.id;
  };
  return rows.slice().sort(compare);
}

/** Clicking the current column flips direction; a newly chosen column gets a sensible default. */
export function nextSortState(
  currentKey: QueueSortKey,
  currentDir: SortDirection,
  clickedKey: QueueSortKey,
): { key: QueueSortKey; dir: SortDirection } {
  if (clickedKey === currentKey) {
    return { key: clickedKey, dir: currentDir === "asc" ? "desc" : "asc" };
  }
  const dir: SortDirection = clickedKey === "created_at" || clickedKey === "id" ? "desc" : "asc";
  return { key: clickedKey, dir };
}
