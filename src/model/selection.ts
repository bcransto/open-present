import { isKnownObject } from '../format';
import type { LessonObject, Page } from '../format';
import type { Bounds, TextMeasurer } from './geometry';
import { groupedWith } from './groups';
import { isClassInk } from './in-class';
import { touchesBox } from './kinds';
import { isLocked } from './locks';
import type { Locks } from './locks';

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
