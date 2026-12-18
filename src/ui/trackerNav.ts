/**
 * Computes how many leading navigation items fit uncut inside `availableWidth`.
 * When all items fit, returns `itemWidths.length` (no overflow button needed).
 * Otherwise reserves `moreButtonWidth + gap` for the overflow menu trigger.
 */
export function computeTrackerNavSplit(
  itemWidths: readonly number[],
  availableWidth: number,
  moreButtonWidth: number,
  gap: number,
): number {
  const count = itemWidths.length;
  if (count === 0) return 0;

  let total = 0;
  for (let i = 0; i < count; i++) {
    total += itemWidths[i] + (i > 0 ? gap : 0);
  }
  if (total <= availableWidth) return count;

  const budget = Math.max(0, availableWidth - moreButtonWidth - gap);
  let used = 0;
  let visible = 0;
  for (let i = 0; i < count; i++) {
    const next = used + (i > 0 ? gap : 0) + itemWidths[i];
    if (next <= budget) {
      used = next;
      visible++;
    } else {
      break;
    }
  }
  return Math.max(1, visible);
}
