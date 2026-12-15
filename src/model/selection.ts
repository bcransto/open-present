import { isKnownObject } from '../format';
import type { LessonObject, Page } from '../format';
import type { Bounds, TextMeasurer } from './geometry';
import { groupedWith } from './groups';
import { isClassInk } from './in-class';
import { touchesBox } from './kinds';
import { isLocked } from './locks';
import type { Locks } from './locks';
import { drawOrder } from './order';

/**
 * True if the object can be selected on the page itself, as against by its
 * row in the layers panel, which selects anything on purpose.
 *
 * A kind of object from a newer build is not drawn, so it is left out: it
 * should not be moved or deleted along with the rest by someone who cannot
 * see it. A locked object is left out too, unless locks are being ignored.
 * And a stroke of class ink is never picked up one stroke at a time.
 *
 * Whatever selects more than the one object under a click asks here. A click
 * keeps the same rule in the page's stylesheet: what is left out here takes
 * no clicks while preparing.
 */
export function canBeSelectedOnPage(object: LessonObject, locks: Locks): boolean {
  return isKnownObject(object) && !isLocked(object, locks) && !isClassInk(object);
}

/** The ids of everything on a page that can be selected on the page itself, in the page's own order. */
export function selectableOn(page: Page, locks: Locks): string[] {
  return page.objects.filter((object) => canBeSelectedOnPage(object, locks)).map((object) => object.id);
}

/**
 * The ids of what a box dragged on a page selects: everything it touches
 * that can be selected on the page, in the page's own order. It need not hold
 * an object whole.
 */
export function boxSelection(page: Page, box: Bounds, measureText: TextMeasurer, locks: Locks): string[] {
  return page.objects
    .filter((object) => canBeSelectedOnPage(object, locks) && touchesBox(object, box, page, measureText))
    .map((object) => object.id);
}

/**
 * These objects, and with them the rest of every group one of them is in:
 * what a click, a Shift-click or a box on the page selects, given what it
 * landed on or touched. So a click on one member of a group selects the group.
 *
 * What was named is kept as it is, in its order. The rest of each group
 * follows, in the page's own order, but only what can be selected on the
 * page: a locked member is left out, as a click on it would leave it out.
 *
 * A row in the layers panel does not ask here. It selects the one object it
 * is the row of, on purpose, so that one member can be worked on by itself.
 * Select All has no need to: everything that can be selected on the page
 * already holds the whole of every group that can be.
 */
export function wholeGroups(page: Page, ids: readonly string[], locks: Locks): string[] {
  const named = new Set(ids);
  const rest = groupedWith(page, ids).filter((object) => !named.has(object.id) && canBeSelectedOnPage(object, locks));
  return [...ids, ...rest.map((object) => object.id)];
}

/**
 * The objects that have a row of their own in the layers panel, in the order
 * the panel lists them: top first, through the class layer, Upper, Middle
 * and Base. That is every object but a stroke of class ink: a page can hold
 * thousands of those, and the panel has one row for them all.
 */
export function rowsOn(page: Page): LessonObject[] {
  return drawOrder(page.objects.filter((object) => !isClassInk(object))).reverse();
}

/** What Shift and a click on a row selects. */
export interface RowRange {
  /** The row the range runs from, which the next Shift and a click runs from too. */
  from: string;
  /** The ids of every row from that one to the one clicked, both included, in the order the panel lists them. */
  ids: string[];
}

/**
 * What Shift and a click on a row selects: every row from the one the range
 * runs from to the one clicked, both included, through whatever layers lie
 * between. It takes the place of what was selected. A row selects its object
 * on purpose, so a locked object between the two is among them.
 *
 * The range runs from the row the selection was last chosen by, a row clicked
 * alone or with Command, while that row is still selected. When the
 * selection was not chosen by its rows, as after a click on the page, a
 * dragged box or Select All, there is no such row, and the range runs from
 * the selected row furthest from the one clicked, so that all of what was
 * selected is kept. The order the selection is in says nothing of either: a
 * click on one of a group puts that one first, and a box gives the order the
 * page holds. Of two rows as far, it is the lower. With nothing selected
 * that has a row, it is the row clicked alone.
 *
 * @param selection the ids of what is selected now
 * @param chosenBy the row the selection was last chosen by, or `null` if it was not chosen by its rows
 * @returns `null` if the row clicked is no row of the page
 */
export function rowRange(page: Page, selection: readonly string[], clicked: string, chosenBy: string | null): RowRange | null {
  const rows = rowsOn(page).map((object) => object.id);
  const to = rows.indexOf(clicked);
  if (to < 0) return null;
  const selected = selection.map((id) => rows.indexOf(id)).filter((row) => row >= 0);
  const chosen = chosenBy !== null && selection.includes(chosenBy) ? rows.indexOf(chosenBy) : -1;
  const away = (row: number): number => Math.abs(row - to);
  // The furthest, and of two as far the lower, which is the later row.
  const furthest = selected.reduce((best, row) => (away(row) > away(best) || (away(row) === away(best) && row > best) ? row : best), to);
  const from = chosen >= 0 ? chosen : furthest;
  return { from: rows[from]!, ids: rows.slice(Math.min(from, to), Math.max(from, to) + 1) };
}
