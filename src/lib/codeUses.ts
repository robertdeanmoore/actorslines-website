/** "1 of 50 uses". Not "1/50 used", which Robert read as the beta places count (WIP #269 F13). */
export function codeUsesLabel(redeemed: number, max: number): string {
  return `${redeemed} of ${max} ${max === 1 ? "use" : "uses"}`;
}
