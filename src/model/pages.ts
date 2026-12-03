/**
 * Which page is in view once the lesson's pages have changed: a page added,
 * deleted or moved, by an edit or by undoing one.
 *
 *   - A page that has just appeared is shown. That covers a new page, a
 *     duplicate, and a deleted page brought back by undo, so whoever made the
 *     change sees what it did.
 *   - Otherwise the page in view stays in view, wherever it has been moved to.
 *   - If the page in view has gone, the page that took its place is shown:
 *     the one that followed it, or the one before if it was the last.
 *
 * @param before the ids of the lesson's pages, in order, before the change
 * @param after their ids afterwards
 * @param inView the id of the page that was in view
 */
export function pageInViewAfter(before: readonly string[], after: readonly string[], inView: string): string {
  const appeared = after.find((id) => !before.includes(id));
  if (appeared !== undefined) return appeared;
  if (after.includes(inView)) return inView;
  const place = Math.max(0, Math.min(before.indexOf(inView), after.length - 1));
  // A lesson always has a page, so there is one at that place.
  return after[place]!;
}
