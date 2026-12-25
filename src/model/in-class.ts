import { isInkObject } from '../format';
import type { InkObject, LessonObject, Page } from '../format';
import type { HeldInClass } from './arrange';
import type { TextMeasurer } from './geometry';
import { gripOf, movesInClass } from './kinds';
import { isLocked } from './locks';
import { drawOrder } from './order';

/**
 * What happened to an object in class. A lesson holds each page as the
 * teacher prepared it, and beside that what happened while teaching it: what
 * was made on the class layer, and how far prepared objects were dragged. The
 * second part is cleared for the next class without touching the first.
 */

/**
 * True for class ink: a stroke on the class layer. A page can hold thousands,
 * so it is drawn, listed and picked up as a whole, never one stroke at a time.
 */
export function isClassInk(object: LessonObject): object is InkObject {
  return isInkObject(object) && object.layer === 'class';
}

/** A page's class ink, in the order it is drawn, bottom first. */
export function classInkOn(page: Page): InkObject[] {
  return drawOrder(page.objects.filter(isClassInk));
}

/** How far an object has been dragged while teaching, from where it was prepared, in points. */
export function classOffset(object: LessonObject): [dx: number, dy: number] {
  const moved = object.movedInClass;
  return moved ? [moved[0], moved[1]] : [0, 0];
}

/**
 * The objects on a page that have been moved in class: each is shown
 * somewhere else while teaching than where it was prepared, which is where it
 * is shown while preparing. In the order they sit on the page. Whatever tells
 * the teacher that a page is carrying moves from a class asks here.
 */
export function movedInClassOn(page: Page): LessonObject[] {
  return page.objects.filter((object) => {
    const [dx, dy] = classOffset(object);
    return dx !== 0 || dy !== 0;
  });
}

/**
 * An object as it was prepared: without how far it has been dragged in class.
 * That happened to the original, in a class, so a copy of an object is made
 * from this. The very same object if it was never moved.
 */
export function asPrepared<T extends LessonObject>(object: T): T {
  if (object.movedInClass === undefined) return object;
  const { movedInClass: _moved, ...prepared } = object;
  return prepared as T;
}

/**
 * What the rule for a drag while teaching needs of an object: the point it is taken hold of by, where it is
 * drawn while teaching, which is the one `gripOf` gives as far from there as the object has been dragged in
 * class, and whether it is showing. See `limitMoveInClass`. `null` for a kind of object from a newer build,
 * which has no place this one knows.
 *
 * @param hidden the ids of the objects on the page that are not showing now: `hiddenOn`
 */
export function heldInClass(object: LessonObject, page: Page, hidden: ReadonlySet<string>, measureText: TextMeasurer): HeldInClass | null {
  const grip = gripOf(object, page, measureText);
  if (!grip) return null;
  const [dx, dy] = classOffset(object);
  return { grip: [grip[0] + dx, grip[1] + dy], shown: !hidden.has(object.id) };
}

/**
 * True if a drag while teaching picks this object up: it is of a kind that is
 * moved in class, which the table of kinds says, and it is not locked. Locks
 * always hold while teaching. The tool that drags, the editing function that
 * saves the move and the command line tool all ask here.
 */
export function canMoveInClass(object: LessonObject): boolean {
  return movesInClass(object) && !isLocked(object, 'kept');
}
