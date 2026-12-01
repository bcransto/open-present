import { describeIssue, validateClassInkStroke, validateObject, validatePage } from '../format';
import type { ClassInkStroke, KnownObject, Lesson, LessonObject, Page, TapAction, Validation } from '../format';
import { CommandError } from './command';
import type { Command } from './command';
import { allIds, idsOnPage, requirePage } from './lookup';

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

function removeItem<T>(list: T[], item: T): void {
  const index = list.indexOf(item);
  if (index !== -1) list.splice(index, 1);
}

/** Takes the items with these ids out of a list and returns them with where they were. */
function takeById<T extends { id: string }>(
  list: T[],
  ids: readonly string[],
  what: string,
): Array<{ index: number; item: T }> {
  const wanted = new Set(ids);
  const taken: Array<{ index: number; item: T }> = [];
  list.forEach((item, index) => {
    if (wanted.has(item.id)) taken.push({ index, item });
  });
  if (taken.length !== wanted.size) {
    const found = new Set(taken.map((entry) => entry.item.id));
    const missing = [...wanted].find((id) => !found.has(id));
    throw new CommandError(`There is no ${what} "${missing}" on this page.`);
  }
  for (const entry of [...taken].reverse()) list.splice(entry.index, 1);
  return taken;
}

/** Puts back what `takeById` took, each item where it was. */
function putBack<T>(list: T[], taken: ReadonlyArray<{ index: number; item: T }>): void {
  for (const entry of taken) list.splice(entry.index, 0, entry.item);
}

/**
 * Removes these ids from every tap action in the lesson, so no button is left
 * pointing at an object that is gone. Returns a function that puts them back.
 */
function detachTargets(lesson: Lesson, ids: ReadonlySet<string>): () => void {
  const changed: Array<{ action: TapAction; toggle: string[] }> = [];
  for (const page of lesson.pages) {
    for (const object of page.objects) {
      const action = object.onTap;
      if (!action || !action.toggle.some((id) => ids.has(id))) continue;
      changed.push({ action, toggle: action.toggle });
      action.toggle = action.toggle.filter((id) => !ids.has(id));
    }
  }
  return () => {
    for (const entry of changed) entry.action.toggle = entry.toggle;
  };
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
export function addPage(page: Page, index?: number): Command {
  return {
    label: 'Add Page',
    do(lesson) {
      assertValid(validatePage(page), 'The new page');
      assertNewIds(lesson, idsOnPage(page));
      const position = index ?? lesson.pages.length;
      if (!Number.isInteger(position) || position < 0 || position > lesson.pages.length) {
        throw new CommandError(`A page cannot be added at position ${position}.`);
      }
      lesson.pages.splice(position, 0, page);
    },
    undo(lesson) {
      removeItem(lesson.pages, page);
    },
  };
}

/** Removes a page and everything on it. A lesson always keeps at least one page. */
export function removePage(pageId: string): Command {
  let removed: { index: number; page: Page } | null = null;
  let reattach = (): void => {};
  return {
    label: 'Delete Page',
    do(lesson) {
      const page = requirePage(lesson, pageId);
      if (lesson.pages.length === 1) throw new CommandError('A lesson needs at least one page.');
      const index = lesson.pages.indexOf(page);
      lesson.pages.splice(index, 1);
      removed = { index, page };
      reattach = detachTargets(lesson, new Set(page.objects.map((object) => object.id)));
    },
    undo(lesson) {
      if (!removed) return;
      reattach();
      lesson.pages.splice(removed.index, 0, removed.page);
    },
  };
}

/** Adds an object to a page. */
export function addObject(pageId: string, object: LessonObject, label = 'Add Object'): Command {
  return {
    label,
    do(lesson) {
      const page = requirePage(lesson, pageId);
      assertValid(validateObject(object), 'The new object');
      assertNewIds(lesson, [object.id]);
      page.objects.push(object);
    },
    undo(lesson) {
      removeItem(requirePage(lesson, pageId).objects, object);
    },
  };
}

/** Removes objects from a page, and from any tap action that pointed at them. */
export function removeObjects(
  pageId: string,
  ids: readonly string[],
  label = ids.length === 1 ? 'Delete Object' : 'Delete Objects',
): Command {
  let taken: Array<{ index: number; item: LessonObject }> = [];
  let reattach = (): void => {};
  return {
    label,
    do(lesson) {
      const page = requirePage(lesson, pageId);
      taken = takeById(page.objects, ids, 'object');
      reattach = detachTargets(lesson, new Set(ids));
    },
    undo(lesson) {
      reattach();
      putBack(requirePage(lesson, pageId).objects, taken);
    },
  };
}

/** Changes some fields of one object: moving it, restyling it, editing its text, changing its layer. */
export function updateObject(pageId: string, id: string, patch: ObjectPatch, label = 'Change Object'): Command {
  const changes = patch as Record<string, unknown>;
  let before: Array<{ key: string; had: boolean; value: unknown }> = [];

  const fieldsOf = (lesson: Lesson): Record<string, unknown> => {
    const object = requirePage(lesson, pageId).objects.find((candidate) => candidate.id === id);
    if (!object) throw new CommandError(`There is no object "${id}" on this page.`);
    return object as unknown as Record<string, unknown>;
  };
  const restore = (fields: Record<string, unknown>): void => {
    for (const { key, had, value } of before) {
      if (had) fields[key] = value;
      else delete fields[key];
    }
  };

  return {
    label,
    do(lesson) {
      if ('id' in changes || 'type' in changes) {
        throw new CommandError("An object's id and type cannot be changed.");
      }
      const fields = fieldsOf(lesson);
      before = Object.keys(changes).map((key) => ({ key, had: key in fields, value: fields[key] }));
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) delete fields[key];
        else fields[key] = value;
      }
      const result = validateObject(fields);
      if (!result.ok) {
        restore(fields);
        assertValid(result, 'The change');
      }
    },
    undo(lesson) {
      restore(fieldsOf(lesson));
    },
  };
}

/** Adds a stroke of class ink to a page. */
export function addClassInk(pageId: string, stroke: ClassInkStroke): Command {
  return {
    label: 'Draw',
    do(lesson) {
      const page = requirePage(lesson, pageId);
      assertValid(validateClassInkStroke(stroke), 'The new stroke');
      assertNewIds(lesson, [stroke.id]);
      page.classInk.push(stroke);
    },
    undo(lesson) {
      removeItem(requirePage(lesson, pageId).classInk, stroke);
    },
  };
}

/** Removes strokes of class ink from a page. This is what the eraser does in teach. */
export function removeClassInk(pageId: string, ids: readonly string[]): Command {
  let taken: Array<{ index: number; item: ClassInkStroke }> = [];
  return {
    label: 'Erase',
    do(lesson) {
      taken = takeById(requirePage(lesson, pageId).classInk, ids, 'stroke');
    },
    undo(lesson) {
      putBack(requirePage(lesson, pageId).classInk, taken);
    },
  };
}

/** Removes all class ink from a page. */
export function clearClassInk(pageId: string): Command {
  let previous: ClassInkStroke[] = [];
  return {
    label: 'Clear Class Ink',
    do(lesson) {
      const page = requirePage(lesson, pageId);
      previous = page.classInk;
      page.classInk = [];
    },
    undo(lesson) {
      requirePage(lesson, pageId).classInk = previous;
    },
  };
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
