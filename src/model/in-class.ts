import { isInkObject } from '../format';
import type { InkObject, Jump, LayerName, Lesson, LessonObject, Page } from '../format';
import { tapActionOf } from './actions';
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
 * - What is showing, where a tap has changed that, is `Shown`, and the pages
 *   that taps have jumped from are the `Trail`. Neither is in the lesson at
 *   all. Together they are `ClassSoFar`, which belongs to the window that is
 *   teaching, and is gone when teaching stops.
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

/** True if the object is showing: as it starts, unless a tap has changed that. */
export function isShown(shown: Shown, object: LessonObject): boolean {
  return shown.get(object.id) ?? object.hidden !== true;
}

/** The ids of the objects on a page that are not showing right now. */
export function hiddenOn(page: Page, shown: Shown): Set<string> {
  return new Set(page.objects.filter((object) => !isShown(shown, object)).map((object) => object.id));
}

/**
 * The pages that taps have jumped from in this class, oldest first, by their
 * ids: where "back to where I was" goes. A trail and not one page, so that a
 * menu, a section of it and a part of the section can be walked back through
 * one at a time. Only a jump made by a tap adds to it. Turning the page by a
 * key or a button does not, so that Back still goes to the page the jump was
 * made from, however far the teacher has turned since.
 */
export type Trail = readonly string[];

/**
 * What the window that is teaching remembers of the class so far, beyond
 * what the lesson holds: what is showing, and the trail of jumps. None of it
 * is in any file. It is one value so that whatever starts a class afresh
 * starts all of it afresh.
 */
export interface ClassSoFar {
  readonly shown: Shown;
  readonly trail: Trail;
}

/** A class as it starts: everything showing as the lesson says it starts, and nowhere to go back to. */
export const AS_CLASS_STARTS: ClassSoFar = { shown: new Map(), trail: [] };

/**
 * The class so far with these pages back as they start, for the next class:
 * whatever a tap showed or hid on them is as the lesson says it starts. This
 * is the part of a reset that is in no file; what a reset takes out of the
 * lesson is `resetPage` in `edit.ts`. Reset Page is this for one page and
 * Reset Lesson for them all. Where taps have jumped from is of no one page,
 * so it is left: a reset of the lesson empties that too, and says so itself.
 *
 * The very class that was given, if no tap has changed those pages: so that
 * whoever offers a reset can tell that there is nothing to put back.
 */
export function asPagesStart(now: ClassSoFar, pages: readonly Page[]): ClassSoFar {
  const shown = new Map(now.shown);
  for (const page of pages) for (const object of page.objects) shown.delete(object.id);
  return shown.size === now.shown.size ? now : { ...now, shown };
}

/**
 * Why a tap on an object does nothing while teaching: it has no action, or
 * it is itself hidden, or its jump has nowhere to go from here.
 */
export type NoTap = 'no-action' | 'hidden' | 'nowhere';

/**
 * What a tap on an object does while teaching, and the class as it is then.
 * One of these for each kind of thing an object can do (`TapDoes`), and
 * `nothing`, with why. Whoever taps carries out the part that is not the
 * model's to do: turning to the page, opening the address.
 */
export type Tap =
  | { does: 'nothing'; why: NoTap; then: ClassSoFar }
  /** What was hidden among its targets is showing, and what was showing is hidden. */
  | { does: 'toggle'; then: ClassSoFar }
  /** The teacher is to be on this page. */
  | { does: 'jump'; to: Page; then: ClassSoFar }
  /** This web address is to be opened. The class is as it was. */
  | { does: 'link'; address: string; then: ClassSoFar };

/**
 * The rule of a tap while teaching: what a tap on this object does, and the
 * class as it then is. The app's tap and the command line's both go by it,
 * so neither can come to tap what the other would not.
 *
 * Only an object that has an action can be tapped, and only while it is
 * itself showing. It does the one thing `tapActionOf` says, which for a tap
 * on linked words of a text box is to open their link. Targets and
 * pages that no longer exist are passed over. Nothing changes, and `then` is
 * the very class that was given, if the tap does nothing.
 *
 * @param letter the place in a text box's words of the letter the tap landed on, if it landed on one: see `tapActionOf`
 */
export function tapOn(now: ClassSoFar, lesson: Lesson, tapped: LessonObject, letter?: number): Tap {
  const nothing = (why: NoTap): Tap => ({ does: 'nothing', why, then: now });
  const action = tapActionOf(tapped, letter);
  if (!action) return nothing('no-action');
  if (!isShown(now.shown, tapped)) return nothing('hidden');
  switch (action.kind) {
    case 'toggle':
      return { does: 'toggle', then: { ...now, shown: toggled(now.shown, lesson, action.targets) } };
    case 'jump': {
      const from = lesson.pages.find((page) => page.objects.some((object) => object.id === tapped.id));
      const landed = from && jumped(action.jump, now.trail, lesson, from);
      return landed ? { does: 'jump', to: landed.to, then: { ...now, trail: landed.trail } } : nothing('nowhere');
    }
    case 'link':
      return { does: 'link', address: action.address, then: now };
  }
}

/** Why a tap on an object does nothing while teaching, or `null` if it does something: see `tapOn`. */
export function whyNoTap(now: ClassSoFar, lesson: Lesson, object: LessonObject, letter?: number): NoTap | null {
  const tap = tapOn(now, lesson, object, letter);
  return tap.does === 'nothing' ? tap.why : null;
}

/** What is showing once each of these targets that was hidden is shown, and each that was showing is hidden. */
function toggled(shown: Shown, lesson: Lesson, targets: readonly string[]): Shown {
  const wanted = new Set(targets);
  const next = new Map(shown);
  for (const page of lesson.pages) {
    for (const object of page.objects) {
      if (wanted.has(object.id)) next.set(object.id, !isShown(shown, object));
    }
  }
  return next;
}

/**
 * Where a jump lands, made from a page, and the trail afterwards, or `null`
 * if it has nowhere to go: no such page, or the page it was made from.
 *
 * Going back takes the newest page off the trail and goes there. A page on
 * the trail that has since been deleted is passed over, and so is the page
 * the jump is made from, where going back would look like nothing: both are
 * dropped on the way. A page is found by its id, so one that has been moved
 * among the others is still where Back goes. Every other jump adds the page
 * it was made from to the trail.
 */
function jumped(jump: Jump, trail: Trail, lesson: Lesson, from: Page): { to: Page; trail: Trail } | null {
  const { pages } = lesson;
  if (jump.to === 'back') {
    for (let last = trail.length - 1; last >= 0; last--) {
      const to = pages.find((page) => page.id === trail[last]);
      if (to && to !== from) return { to, trail: trail.slice(0, last) };
    }
    return null;
  }
  const here = pages.indexOf(from);
  const to = jump.to === 'page' ? pages.find((page) => page.id === jump.page) : pages[{ first: 0, previous: here - 1, next: here + 1, last: pages.length - 1 }[jump.to]];
  return to && to !== from ? { to, trail: [...trail, from.id] } : null;
}
