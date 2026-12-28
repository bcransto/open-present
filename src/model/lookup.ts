import type { Lesson, LessonObject, Page } from '../format';
import { CommandError } from './command';

/** The page with this id. Throws a CommandError if there is none. */
export function requirePage(lesson: Lesson, pageId: string): Page {
  const page = lesson.pages.find((candidate) => candidate.id === pageId);
  if (!page) throw new CommandError(`There is no page "${pageId}" in this lesson.`);
  return page;
}

/**
 * The page a number names, counting from 1 as a person does. Throws a
 * CommandError if the lesson has no such page, which says how many it has.
 * Whatever is asked for a page by its number asks here: the page in view, a
 * step for the command line, and a picture of a page.
 */
export function pageNumbered(lesson: Lesson, number: number): Page {
  const page = lesson.pages[number - 1];
  if (!page) throw new CommandError(`There is no page ${number}. The lesson has ${lesson.pages.length}.`);
  return page;
}

/** The object with this id on a page, if there is one. */
export function findObject(page: Page, id: string | null): LessonObject | undefined {
  return id === null ? undefined : page.objects.find((object) => object.id === id);
}

/** The objects with these ids on a page, in the order they sit on the page. An id that nothing there has is passed over. */
export function objectsOn(page: Page, ids: readonly string[]): LessonObject[] {
  const wanted = new Set(ids);
  return page.objects.filter((object) => wanted.has(object.id));
}

/** A page's own id and the ids of everything on it. */
export function idsOnPage(page: Page): string[] {
  return [page.id, ...page.objects.map((object) => object.id)];
}

/** Every id in the lesson: pages and objects. */
export function allIds(lesson: Lesson): Set<string> {
  return new Set(lesson.pages.flatMap(idsOnPage));
}

/** Every id that names a page in the lesson: its pages' own, and whatever a jump to a chosen page gives, though no page has it. */
export function pageIdsNamed(lesson: Lesson): Set<string> {
  return new Set(lesson.pages.flatMap((page) => [page.id, ...page.objects.flatMap((object) => (object.jump?.to === 'page' ? [object.jump.page] : []))]));
}

/** The id of every group in the lesson: whatever any object on any page gives as its group. */
export function groupIds(lesson: Lesson): Set<string> {
  return new Set(lesson.pages.flatMap((page) => page.objects.flatMap((object) => object.group ?? [])));
}
