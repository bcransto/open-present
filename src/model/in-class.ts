import { isInkObject } from '../format';
import type { InkObject, LayerName, Lesson, LessonObject, Page } from '../format';
import { hasAction, tapTargets } from './actions';
import type { TextMeasurer } from './geometry';
import { gripOf, movesInClass } from './kinds';
import { isLocked } from './locks';
import { drawOrder } from './order';

/**
 * What happened in class. A lesson holds each page as the teacher prepared
 * it, and beside that what happened while teaching it. This is the one home
 * of the second part: what it is, and how it is read.
 *
 * - What was made in class is on the class layer: `isMadeInClass`.
 * - How far a prepared object was dragged in class is kept on the object,
 *   beside where it was prepared: `classOffset`.
 * - What is showing, where a tap has changed that, is `Shown`. It is not in
 *   the lesson at all. It belongs to the window that is teaching, and is
 *   gone when teaching stops.
 *
 * The first two are in the lesson's file, and are cleared for the next class
 * without touching what was prepared. Which kinds of object a drag moves in
 * class is the table of kinds' to say (`movesInClass`), and how far a drag
 * may go is `limitMoveInClass`.
 */

/** The layer that holds what was made in class, and nothing that was prepared. */
export const CLASS_LAYER = 'class' satisfies LayerName;

/** True for an object that was made in class, whatever kind it is: it is on the class layer. */
export function isMadeInClass(object: LessonObject): boolean {
  return object.layer === CLASS_LAYER;
}

/**
 * True for class ink: a stroke on the class layer. A page can hold thousands,
 * so it is drawn, listed and picked up as a whole, never one stroke at a time.
 */
export function isClassInk(object: LessonObject): object is InkObject {
  return isInkObject(object) && isMadeInClass(object);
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
 * The point an object is taken hold of by, where it is drawn while teaching: the one `gripOf` gives, as far
 * from there as the object has been dragged in class. A drag while teaching goes by it: see
 * `limitMoveInClass`. `null` for a kind of object that is not picked up while teaching, and for a kind from a
 * newer build, which has no place this one knows.
 */
export function gripInClass(object: LessonObject, page: Page, measureText: TextMeasurer): [x: number, y: number] | null {
  const grip = gripOf(object, page, measureText);
  if (!grip) return null;
  const [dx, dy] = classOffset(object);
  return [grip[0] + dx, grip[1] + dy];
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

/**
 * Which objects are showing right now, while teaching, where that differs
 * from how they start: an object's id, and whether it is shown.
 *
 * This belongs to the teaching session, not to the lesson. The file only ever
 * holds each object's starting state.
 */
export type Shown = ReadonlyMap<string, boolean>;

/** What is showing as teaching starts: everything as the lesson says it starts. */
export const AS_CLASS_STARTS: Shown = new Map();

/** True if the object is showing: as it starts, unless a tap has changed that. */
export function isShown(shown: Shown, object: LessonObject): boolean {
  return shown.get(object.id) ?? object.hidden !== true;
}

/** The ids of the objects on a page that are not showing right now. */
export function hiddenOn(page: Page, shown: Shown): Set<string> {
  return new Set(page.objects.filter((object) => !isShown(shown, object)).map((object) => object.id));
}

/** Why a tap on an object does nothing while teaching: it has nothing to show or hide, or it is itself hidden. */
export type NoTap = 'no-action' | 'hidden';

/**
 * The rule of a tap while teaching: why a tap on this object does nothing, or
 * `null` if it does something. Only a button can be tapped, which is an
 * object with something to show or hide, and only while it is itself showing.
 * The app's tap and the command line's go by this one rule, and `afterTap`
 * keeps it, so neither can come to tap what the other would not.
 */
export function whyNoTap(shown: Shown, object: LessonObject): NoTap | null {
  if (!hasAction(object)) return 'no-action';
  return isShown(shown, object) ? null : 'hidden';
}

/**
 * What is showing after an object is tapped: each of its targets that was
 * hidden is shown, and each that was showing is hidden. Targets that no longer
 * exist are passed over. Nothing changes if the tap does nothing: `whyNoTap`.
 */
export function afterTap(shown: Shown, lesson: Lesson, tapped: LessonObject): Shown {
  if (whyNoTap(shown, tapped) !== null) return shown;
  const wanted = new Set(tapTargets(tapped));
  const next = new Map(shown);
  for (const page of lesson.pages) {
    for (const object of page.objects) {
      if (wanted.has(object.id)) next.set(object.id, !isShown(shown, object));
    }
  }
  return next;
}
