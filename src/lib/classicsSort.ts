/**
 * Pure helpers for the /classics catalogue (WIP #326).
 *
 * No React, DOM or Vite imports so `node --test` can import this module directly.
 */

export interface ClassicPlay {
  id: string;
  slug?: string;
  title: string;
  sortTitle?: string;
  author: string;
  authorDeathYear?: number;
  year?: number | string;
  era?: string;
  genre?: string;
  blurb?: string;
  actCount?: number;
  sceneCount?: number;
  characterCount?: number;
  lineCount?: number;
  assetPath?: string;
  sha256?: string;
  gzipBytes?: number;
  uncompressedBytes?: number;
  schemaVersion?: number;
  sourceGutenbergId?: number;
  publicDomainBasis?: string;
  isStarterClassic?: boolean;
}

export interface ClassicsManifest {
  schemaVersion?: number;
  playExportSchemaVersion?: number;
  generatedAt?: string;
  playCount?: number;
  plays: ClassicPlay[];
}

export interface LetterGroup<T> {
  letter: string;
  plays: T[];
}

const LEADING_ARTICLE = /^(the|a|an)\s+/i;

/** Strips a leading English article ("The ", "A ", "An ") and trims surrounding whitespace. */
export function sortTitle(title: string): string {
  return title.replace(LEADING_ARTICLE, "").trim();
}

/** Buckets a title by the first significant letter, or "#" for anything else (digits, blanks, symbols). */
export function bucketLetter(title: string): string {
  const first = sortTitle(title).trim().charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : "#";
}

/** Returns a new array sorted A–Z by sort title, with a full-title tiebreak. */
export function sortPlays<T extends { title: string }>(plays: readonly T[]): T[] {
  return [...plays].sort((a, b) => {
    const bySortTitle = sortTitle(a.title).localeCompare(sortTitle(b.title), "en", { sensitivity: "base" });
    if (bySortTitle !== 0) return bySortTitle;
    return a.title.localeCompare(b.title, "en", { sensitivity: "base" });
  });
}

/** Sorts then groups by letter: "#" first when present, then A–Z, empty buckets omitted. */
export function groupPlaysByLetter<T extends { title: string }>(plays: readonly T[]): LetterGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const play of sortPlays(plays)) {
    const letter = bucketLetter(play.title);
    const bucket = buckets.get(letter);
    if (bucket) bucket.push(play);
    else buckets.set(letter, [play]);
  }

  const letters = [...buckets.keys()].sort((a, b) => {
    if (a === "#") return -1;
    if (b === "#") return 1;
    return a.localeCompare(b, "en");
  });

  return letters.map((letter) => ({ letter, plays: buckets.get(letter) as T[] }));
}

/** Case-insensitive substring filter across title, author, genre, era, blurb and year. */
export function filterPlays(plays: readonly ClassicPlay[], query: string): ClassicPlay[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...plays];

  return plays.filter((play) =>
    [play.title, play.author, play.genre, play.era, play.blurb, String(play.year ?? "")].some(
      (value) => value != null && value.toLowerCase().includes(q),
    ),
  );
}
