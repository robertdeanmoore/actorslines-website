export interface BentoTileLayout {
  hero: boolean;
  wide: boolean;
  span?: 2;
}

export function getBentoTileLayout(index: number, total: number): BentoTileLayout {
  if (total <= 1) {
    return { hero: false, wide: true };
  }
  if (total === 2) {
    return { hero: false, wide: false, span: index === 1 ? 2 : undefined };
  }
  if (total === 3) {
    return { hero: index === 0, wide: false, span: index > 0 ? 2 : undefined };
  }
  if (total === 4) {
    return { hero: index === 0, wide: false, span: index === 3 ? 2 : undefined };
  }
  const rem = (total - 5) % 3;
  return {
    hero: index === 0,
    wide: rem === 1 && index === total - 1,
    span: rem === 2 && index === total - 1 ? 2 : undefined,
  };
}
