import { describeIssue, validateObject, validatePage } from '../format';
import type { KnownObject, Lesson, LessonObject, Page, Validation } from '../format';
import { LARGEST_PAGE_SIDE, SMALLEST_PAGE_SIDE } from './blank';
import { CommandError } from './command';
import type { Command } from './command';
import { allIds, findObject, idsOnPage, requirePage } from './lookup';
import { withReferencesSpread, withoutJumpsTo, withoutReferences } from './references';

/**
 * New values for some of an object's fields. `undefined` removes an optional
 * field. An object's `id` and `type` never change.
 */
export type ObjectPatch = PatchOf<KnownObject>;
/** Taken one kind at a time, so a patch holds fields of a single kind. */
type PatchOf<T> = T extends KnownObject ? Partial<Omit<T, 'id' | 'type'>> : never;

function assertValid(result: Validation<unknown>, what: string): void {
  const issue = result.ok ? undefined : result.issues[0];
  if (issue) throw new CommandError(`${what} is not valid: ${describeIssue(issue)}.`);
}

function assertNewIds(lesson: Lesson, ids: readonly string[]): void {
  const taken = allIds(lesson);
  for (const id of ids) {
    if (taken.has(id)) throw new CommandError(`The id "${id}" is already used in this lesson.`);
  }
}

/**
 * A command that changes the lesson's pages.
 *
 * Nothing inside a lesson is ever altered once it is there. `change` works out
 * a new list of pages, in which whatever changed is a fresh copy and
 * everything else is the very same page or object as before. So
 * anything holding one of those can tell whether it changed by asking whether
 * it is still the same one, and a page or object in hand is never changed
 * from under whoever holds it.
 *
 * Undo puts back the list of pages there was before, which is exact: every
 * field of every object is as it was, in the order it was in.
 *
 * @param change must not alter the lesson. It may throw a CommandError, and the lesson is then untouched.
 */
function changesPages(label: string, change: (lesson: Lesson) => Page[]): Command {
  let before: Page[] | null = null;
  return {
    label,
    do(lesson) {
      const after = change(lesson);
      before = lesson.pages;
      lesson.pages = after;
    },
    undo(lesson) {
      if (before) lesson.pages = before;
    },
  };
}

/** The lesson's pages with one of them swapped for a changed copy. */
function withPage(lesson: Lesson, pageId: string, change: (page: Page) => Page): Page[] {
  const page = requirePage(lesson, pageId);
  const changed = change(page);
  return lesson.pages.map((each) => (each === page ? changed : each));
}

/** A list without the items that have these ids. Throws if one of them is not in it. */
function without<T extends { id: string }>(list: readonly T[], ids: readonly string[], what: string): T[] {
  const wanted = new Set(ids);
  const kept = list.filter((item) => !wanted.has(item.id));
  if (list.length - kept.length !== wanted.size) {
    const found = new Set(list.map((item) => item.id));
    const missing = [...wanted].find((id) => !found.has(id));
    throw new CommandError(`There is no ${what} "${missing}" on this page.`);
  }
  return kept;
}

export function setTitle(title: string): Command {
  let previous = '';
  return {
    label: 'Rename Lesson',
    do(lesson) {
      previous = lesson.title;
      lesson.title = title;
    },
    undo(lesson) {
      lesson.title = previous;
    },
  };
}

/** Adds a page at `index`, or at the end. */
export function addPage(page: Page, index?: number, label = 'Add Page'): Command {
  return changesPages(label, (lesson) => {
    assertValid(validatePage(page), 'The new page');
    assertNewIds(lesson, idsOnPage(page));
    const position = index ?? lesson.pages.length;
    if (!Number.isInteger(position) || position < 0 || position > lesson.pages.length) {
      throw new CommandError(`A page cannot be added at position ${position}.`);
    }
    return [...lesson.pages.slice(0, position), page, ...lesson.pages.slice(position)];
  });
}

/**
 * Removes a page and everything on it, and takes it off anything that showed
 * or hid what was on it, or jumped to it. A lesson always keeps at least one page.
 */
export function removePage(pageId: string): Command {
  return changesPages('Delete Page', (lesson) => {
    const page = requirePage(lesson, pageId);
    if (lesson.pages.length === 1) throw new CommandError('A lesson needs at least one page.');
    const rest = lesson.pages.filter((each) => each !== page);
    return withoutJumpsTo(withoutReferences(rest, new Set(page.objects.map((object) => object.id))), page.id);
  });
}

/**
 * Moves a page to a place among the others.
 *
 * @param index where it ends up among the lesson's pages, counting from 0
 */
export function reorderPage(pageId: string, index: number): Command {
  return changesPages('Move Page', (lesson) => {
    const page = requirePage(lesson, pageId);
    if (!Number.isInteger(index) || index < 0 || index >= lesson.pages.length) {
      throw new CommandError(`A page cannot be moved to position ${index}.`);
    }
    const others = lesson.pages.filter((each) => each !== page);
    return [...others.slice(0, index), page, ...others.slice(index)];
  });
}

/**
 * Gives a blank page a size, in points. A page from a PDF is refused: it is
 * the size of the PDF page it shows. Everything on the page stays where it is.
 */
export function resizePage(pageId: string, size: readonly [width: number, height: number]): Command {
  const [width, height] = size;
  return changesPages('Change Page Size', (lesson) => {
    if (requirePage(lesson, pageId).background) throw new CommandError('A page from a PDF keeps the size of the PDF page.');
    const fits = (side: number): boolean => side >= SMALLEST_PAGE_SIDE && side <= LARGEST_PAGE_SIDE;
    if (!fits(width) || !fits(height)) {
      throw new CommandError(`A page can be from ${SMALLEST_PAGE_SIDE} to ${LARGEST_PAGE_SIDE} points each way.`);
    }
    return withPage(lesson, pageId, (page) => ({ ...page, size: [width, height] }));
  });
}

/** Adds an object to a page. */
export function addObject(pageId: string, object: LessonObject, label = 'Add Object'): Command {
  return changesPages(label, (lesson) => {
    requirePage(lesson, pageId);
    assertValid(validateObject(object), 'The new object');
    assertNewIds(lesson, [object.id]);
    return withPage(lesson, pageId, (page) => ({ ...page, objects: [...page.objects, object] }));
  });
}

/** Removes objects from a page, and from any tap action that pointed at them. */
export function removeObjects(
  pageId: string,
  ids: readonly string[],
  label = ids.length === 1 ? 'Delete Object' : 'Delete Objects',
): Command {
  return changesPages(label, (lesson) => {
    const pages = withPage(lesson, pageId, (page) => ({ ...page, objects: without(page.objects, ids, 'object') }));
    return withoutReferences(pages, new Set(ids));
  });
}

/**
 * Puts several objects where one was, for each of some of a page's objects,
 * as when the middle of a stroke of ink is rubbed out and leaves two. The
 * first of an object's parts is the object itself, changed: it has the
 * object's id. The rest have ids nothing in the lesson has. They take the
 * object's place among the page's objects, in the order given, so parts that
 * keep its layer and its `z` are drawn where it was among the others.
 * Whatever showed or hid an object shows or hides all its parts.
 *
 * It is one change however many objects it is given, and looks through the
 * lesson once for all of them: a rub of the eraser can cut hundreds of strokes.
 *
 * @param parts what each object becomes, by the object's id
 */
export function splitObjects(pageId: string, parts: ReadonlyMap<string, readonly LessonObject[]>, label = 'Split Objects'): Command {
  return changesPages(label, (lesson) => {
    const onPage = new Set(requirePage(lesson, pageId).objects.map((object) => object.id));
    const made: string[] = [];
    /** For each object left in more than one part, the ids of its parts. */
    const spread = new Map<string, string[]>();
    for (const [id, into] of parts) {
      if (!onPage.has(id)) throw new CommandError(`There is no object "${id}" on this page.`);
      const [first, ...rest] = into;
      if (first?.id !== id) throw new CommandError(`The first part of "${id}" has to be the object itself.`);
      for (const part of into) assertValid(validateObject(part), 'A part');
      for (const part of rest) made.push(part.id);
      if (rest.length > 0) spread.set(id, into.map((part) => part.id));
    }
    if (new Set(made).size !== made.length) throw new CommandError('Two parts cannot have one id.');
    assertNewIds(lesson, made);
    const pages = withPage(lesson, pageId, (page) => ({ ...page, objects: page.objects.flatMap((each) => parts.get(each.id) ?? [each]) }));
    return spread.size > 0 ? withReferencesSpread(pages, spread) : pages;
  });
}

/** A field that some kind of object may carry or not. */
type OptionalField = KnownObject extends infer Kind ? (Kind extends unknown ? { [Field in keyof Kind]-?: object extends Pick<Kind, Field> ? Field : never }[keyof Kind] : never) : never;

/**
 * The fields an object carries only while it has something to say by them, in the order they are
 * written among themselves. These are the ones an action takes off and may put back: a lock, a
 * turn, a mirroring, a crop, a group. One that is put on goes just before the first of those after it in
 * this order that the object carries, and last if it carries none of them, as any new field does.
 *
 * This says where a field sits, and nothing of the numbers in other fields. Taking such a field
 * off and putting it back leaves it where it was when the fields of this sort that the object
 * carries sit together, after its other fields, in this order. Then an action and the one that
 * undoes it leave the lesson saved as the same text if they also put every number back. A lock
 * and an unlock change no number. Two flips put every one back, but for a turned picture that a
 * flip has to bring back within reach of the page, which `keptInReach` tells of. A turn and a turn back put
 * `rotation` back where it was, and can leave the object's place a hundredth off, which is the
 * turn's rounding, or a long way off when either turn is brought back within reach of the page. None of that
 * is a matter of order.
 *
 * Where those fields do not sit so, the field goes to its place by this order and not back to
 * where it was. That is so of a text box from an older file, or one written by hand, with
 * `autoWidth` after its `width`, among its other fields: unticked and ticked again, `autoWidth` is
 * with the fields at the end. The app itself makes a box without the field and puts it on at the
 * end. And it is so of a file from before this rule, which can hold these fields in the order
 * they were once put on. Nothing reads a lesson by the order of its fields: the order only decides whether
 * two files are the same bytes.
 */
const OPTIONAL_IN_ORDER = everyOptionalField(['label', 'autoWidth', 'runs', 'rotation', 'flipHorizontal', 'flipVertical', 'crop', 'group', 'hidden', 'locked', 'onTap', 'jump', 'link', 'movedInClass']);

/**
 * A list of the fields that may be absent, as it is given. It does not compile if one is left out,
 * so a field of that sort added to the format has to be given a place. A list, so that no two can
 * share a place.
 */
function everyOptionalField<const Fields extends readonly OptionalField[]>(fields: Fields & ([OptionalField] extends [Fields[number]] ? unknown : never)): readonly string[] {
  return fields;
}

/** An object with a field it did not carry put on, in its place: see `OPTIONAL_IN_ORDER`. */
function withFieldPutOn(object: Record<string, unknown>, field: string, value: unknown): Record<string, unknown> {
  const place = OPTIONAL_IN_ORDER.indexOf(field);
  // A field that is not of this sort has no place, and goes last. Nor is it what another is put before.
  const after = place < 0 ? undefined : Object.keys(object).find((other) => OPTIONAL_IN_ORDER.indexOf(other) > place);
  if (after === undefined) return { ...object, [field]: value };
  return Object.fromEntries(Object.entries(object).flatMap((entry) => (entry[0] === after ? [[field, value], entry] : [entry])));
}

/** Changes some fields of one object: moving it, restyling it, editing its text, changing its layer. */
export function updateObject(pageId: string, id: string, patch: ObjectPatch, label = 'Change Object'): Command {
  const changes = patch as Record<string, unknown>;
  return changesPages(label, (lesson) => {
    if ('id' in changes || 'type' in changes) {
      throw new CommandError("An object's id and type cannot be changed.");
    }
    const object = findObject(requirePage(lesson, pageId), id);
    if (!object) throw new CommandError(`There is no object "${id}" on this page.`);

    // A copy with the changes made. A field that is already there keeps its
    // place, one set to `undefined` is taken out, and a new one goes last, or
    // to its place among the fields that come and go: see `OPTIONAL_IN_ORDER`.
    let changed: Record<string, unknown> = { ...object };
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete changed[key];
      else if (key in changed) changed[key] = value;
      else changed = withFieldPutOn(changed, key, value);
    }
    assertValid(validateObject(changed), 'The change');

    return withPage(lesson, pageId, (page) => ({
      ...page,
      objects: page.objects.map((each) => (each === object ? (changed as unknown as LessonObject) : each)),
    }));
  });
}

/** Several commands as one step, undone together. If one fails, the ones before it are undone. */
export function batch(label: string, commands: readonly Command[]): Command {
  return {
    label,
    do(lesson) {
      const done: Command[] = [];
      try {
        for (const command of commands) {
          command.do(lesson);
          done.push(command);
        }
      } catch (error) {
        for (const command of done.reverse()) command.undo(lesson);
        throw error;
      }
    },
    undo(lesson) {
      for (const command of [...commands].reverse()) command.undo(lesson);
    },
  };
}
