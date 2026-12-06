import { isKnownObject } from './types';
import type { KnownObject, Lesson, LessonObject, ObjectType } from './types';

/**
 * The files inside the lesson file that each kind of object needs, by their
 * paths. Whatever has to know which files a lesson uses asks here: opening a
 * lesson, to say what is missing, and copying objects, to send their files
 * along. A new kind does not compile until it has answered.
 */
const FILES: { [T in ObjectType]: (object: Extract<KnownObject, { type: T }>) => readonly string[] } = {
  text: () => [],
  shape: () => [],
  ink: () => [],
  image: (object) => [object.asset],
  polygon: () => [],
};

/**
 * The paths of the files an object needs: a picture's one file. None for a
 * kind of object from a newer build, whose fields this one cannot read.
 */
export function assetsOf(object: LessonObject): readonly string[] {
  if (!isKnownObject(object)) return [];
  // The table is keyed by type, so the entry found is the one for this object.
  return (FILES[object.type] as (object: KnownObject) => readonly string[])(object);
}

/** A file a lesson names, and what names it. */
export interface NamedAsset {
  path: string;
  usedAs: 'background' | 'picture';
}

/** Every file a lesson names, each once, in the order they are first met: page by page, a page's background before what is on it. */
export function namedAssets(lesson: Lesson): NamedAsset[] {
  const found = new Map<string, NamedAsset>();
  const note = (path: string, usedAs: NamedAsset['usedAs']): void => {
    if (!found.has(path)) found.set(path, { path, usedAs });
  };
  for (const page of lesson.pages) {
    if (page.background) note(page.background.asset, 'background');
    for (const object of page.objects) for (const path of assetsOf(object)) note(path, 'picture');
  }
  return [...found.values()];
}
