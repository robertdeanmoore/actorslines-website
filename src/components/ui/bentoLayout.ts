export type BentoGridMode = "single" | "two-col" | "asymmetric" | "six-col";

/** Picks the grid template that keeps every count from 1 up orphan-free. */
export function getBentoGridMode(total: number): BentoGridMode {
  if (total <= 1) return "single";
  if (total === 2 || total === 4) return "two-col";
  if (total === 3 || total === 5) return "asymmetric";
  return "six-col";
}

export interface BentoTileLayout {
  hero: boolean;
  wide: boolean;
  span?: 2 | 3;
}

/**
 * Per-tile placement for zero-orphan rows on the 6-column grid: rows of 3 use span 2, rows of
 * 2 use span 3, so totals like 7, 8, 10, 11 always land on full rows.
 */
export function getBentoTileLayout(index: number, total: number): BentoTileLayout {
  if (total <= 1) {
    return { hero: true, wide: true };
  }
  if (total === 2 || total === 4) {
    return { hero: false, wide: false };
  }
  if (total === 3) {
    return index === 0 ? { hero: true, wide: false } : { hero: false, wide: false, span: 2 };
  }
  if (total === 5) {
    return index === 0 ? { hero: true, wide: false } : { hero: false, wide: false };
  }

  const rem = total % 3;
  const fromEnd = rem === 2 ? 2 : 4; // rem 0: none; rem 1: last 4; rem 2: last 2
  const inFinalPair = total - index <= fromEnd;
  return {
    hero: false,
    wide: false,
    span: rem === 0 ? 2 : inFinalPair ? 3 : 2,
  };
}
