import type { Lesson, LessonObject, Page } from '../format';
import { CommandError } from './command';

/** The page with this id. Throws a CommandError if there is none. */
export function requirePage(lesson: Lesson, pageId: string): Page {
  const page = lesson.pages.find((candidate) => candidate.id === pageId);
  if (!page) throw new CommandError(`There is no page "${pageId}" in this lesson.`);
  return page;
}

/** The object with this id on a page, if there is one. */
export function findObject(page: Page, id: string | null): LessonObject | undefined {
  return id === null ? undefined : page.objects.find((object) => object.id === id);
}

/** A page's own id and the ids of everything on it. */
export function idsOnPage(page: Page): string[] {
  return [page.id, ...page.objects.map((object) => object.id)];
}

/** Every id in the lesson: pages and objects. */
export function allIds(lesson: Lesson): Set<string> {
  return new Set(lesson.pages.flatMap(idsOnPage));
}

/** The id of every group in the lesson: whatever any object on any page gives as its group. */
export function groupIds(lesson: Lesson): Set<string> {
  return new Set(lesson.pages.flatMap((page) => page.objects.flatMap((object) => object.group ?? [])));
}
