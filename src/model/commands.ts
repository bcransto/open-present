import { describeIssue, validateClassInkStroke, validateObject, validatePage } from '../format';
import type { ClassInkStroke, KnownObject, Lesson, LessonObject, Page, Validation } from '../format';
import { LARGEST_PAGE_SIDE, SMALLEST_PAGE_SIDE } from './blank';
import { CommandError } from './command';
import type { Command } from './command';
import { allIds, findObject, idsOnPage, requirePage } from './lookup';
import { withoutReferences } from './references';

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
 * everything else is the very same page, object or stroke as before. So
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

/** Removes a page and everything on it. A lesson always keeps at least one page. */
export function removePage(pageId: string): Command {
  return changesPages('Delete Page', (lesson) => {
    const page = requirePage(lesson, pageId);
    if (lesson.pages.length === 1) throw new CommandError('A lesson needs at least one page.');
    const rest = lesson.pages.filter((each) => each !== page);
    return withoutReferences(rest, new Set(page.objects.map((object) => object.id)));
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
    // place, a new one goes last, and one set to `undefined` is taken out.
    const changed: Record<string, unknown> = { ...object };
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) delete changed[key];
      else changed[key] = value;
    }
    assertValid(validateObject(changed), 'The change');

    return withPage(lesson, pageId, (page) => ({
      ...page,
      objects: page.objects.map((each) => (each === object ? (changed as unknown as LessonObject) : each)),
    }));
  });
}

/** Adds a stroke of class ink to a page. */
export function addClassInk(pageId: string, stroke: ClassInkStroke): Command {
  return changesPages('Draw', (lesson) => {
    requirePage(lesson, pageId);
    assertValid(validateClassInkStroke(stroke), 'The new stroke');
    assertNewIds(lesson, [stroke.id]);
    return withPage(lesson, pageId, (page) => ({ ...page, classInk: [...page.classInk, stroke] }));
  });
}

/** Removes strokes of class ink from a page. This is what the eraser does in teach. */
export function removeClassInk(pageId: string, ids: readonly string[]): Command {
  return changesPages('Erase', (lesson) =>
    withPage(lesson, pageId, (page) => ({ ...page, classInk: without(page.classInk, ids, 'stroke') })),
  );
}

/** Removes all class ink from a page. */
export function clearClassInk(pageId: string): Command {
  return changesPages('Clear Class Ink', (lesson) => withPage(lesson, pageId, (page) => ({ ...page, classInk: [] })));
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
