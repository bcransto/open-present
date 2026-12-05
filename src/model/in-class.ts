import { isShapeObject, isTextObject } from '../format';
import type { LessonObject } from '../format';
import { positionOf } from './kinds';
import { isLocked } from './locks';

/**
 * What happened to an object in class. A lesson holds each page as the
 * teacher prepared it, and beside that what happened while teaching it: the
 * class ink, and how far objects were dragged. The second part is cleared for
 * the next class without touching the first.
 */

/** How far an object has been dragged while teaching, from where it was prepared, in points. */
export function classOffset(object: LessonObject): [dx: number, dy: number] {
  const moved = object.movedInClass;
  return moved ? [moved[0], moved[1]] : [0, 0];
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
 * True if a drag while teaching picks this object up: a text box or a shape
 * that is not locked. Locks always hold while teaching. Ink is not picked up
 * while teaching, so a drag over it goes to what is underneath.
 */
export function canMoveInClass(object: LessonObject): boolean {
  return (isTextObject(object) || isShapeObject(object)) && !isLocked(object, 'kept');
}
