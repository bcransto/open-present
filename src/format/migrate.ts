import { LessonFormatError } from './errors';

/** A parsed lesson.json of some older version, before validation. */
export type RawLesson = Record<string, unknown>;

/** Upgrades a document by exactly one format version. It may change it in place. */
export type Migration = (doc: RawLesson) => RawLesson;

export type MigrationTable = Readonly<Record<number, Migration>>;

function isFields(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Version 1 kept what was drawn while teaching in a list of its own on each
 * page, `classInk`, of strokes that were not objects. Version 2 has a fourth
 * layer for it, above Upper, which holds ordinary objects. So each stroke
 * becomes an ink object on the class layer, after the page's other objects,
 * with the order it was drawn in as its `z`. Its fields are set out as those
 * of a stroke drawn in class today, and any this build does not know follow.
 */
function classInkToClassLayer(doc: RawLesson): RawLesson {
  if (!Array.isArray(doc.pages)) return doc;
  doc.pages.forEach((page: unknown, index) => {
    if (!isFields(page)) return;
    const { classInk } = page;
    // A file that broke version 1's rules is refused, not quietly mended.
    if (!Array.isArray(classInk)) {
      throw new LessonFormatError('invalid', `This lesson cannot be opened: pages[${index}].classInk must be a list.`);
    }
    const strokes = classInk.map((stroke: unknown, z) => {
      const { id, ...rest } = isFields(stroke) ? stroke : {};
      return { id, type: 'ink', layer: 'class', z, ...rest };
    });
    page.objects = Array.isArray(page.objects) ? [...page.objects, ...strokes] : page.objects;
    delete page.classInk;
  });
  return doc;
}

/**
 * One function per step: `MIGRATIONS[n]` turns a version-n document into
 * version n + 1.
 *
 * When the format changes shape (a rename or a restructure, not a new optional
 * field), bump FORMAT_VERSION, add the step here, and add a fixture for the
 * version being left behind.
 */
export const MIGRATIONS: MigrationTable = { 1: classInkToClassLayer };

/** Runs every step from `from` up to `to`, in order. */
export function migrate(
  doc: RawLesson,
  from: number,
  to: number,
  migrations: MigrationTable = MIGRATIONS,
): RawLesson {
  let current = doc;
  for (let version = from; version < to; version++) {
    const step = migrations[version];
    if (!step) {
      throw new LessonFormatError(
        'unsupported-version',
        `This lesson uses format version ${version}, which this version of OpenPresent can no longer upgrade.`,
      );
    }
    current = step(current);
    current.formatVersion = version + 1;
  }
  return current;
}
