import { isInkObject } from '../format';
import type { InkObject, LessonObject, Page } from '../format';
import { movesInClass, positionOf } from './kinds';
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
 * Where an object is while teaching, as the point a drag moves: where it was
 * prepared, and as far from there as it has been dragged in class. `null` for
 * a kind of object from a newer build, which has no place this one knows.
 */
export function positionInClass(object: LessonObject): [x: number, y: number] | null {
  const position = positionOf(object);
  if (!position) return null;
  const [dx, dy] = classOffset(object);
  return [position[0] + dx, position[1] + dy];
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
