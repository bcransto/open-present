import { LessonFormatError } from './errors';
import { MIGRATIONS, migrate } from './migrate';
import type { MigrationTable, RawLesson } from './migrate';
import { isKnownObject } from './types';
import type { Lesson } from './types';
import { describeIssue, validateLesson } from './validate';
import type { Issue } from './validate';
import { FORMAT, FORMAT_VERSION } from './version';

export interface OpenedLesson {
  lesson: Lesson;
  /** True for a lesson saved by a newer build. It can be shown but not saved. */
  readOnly: boolean;
  /**
   * The version the file was in if it was upgraded while opening, else `null`.
   * The upgrade is in memory only: the file changes when the user saves.
   */
  migratedFrom: number | null;
  /** Things the teacher should be told. Empty when all is well. */
  warnings: string[];
}

export interface ParseOptions {
  /** For tests. Defaults to this build's FORMAT_VERSION. */
  currentVersion?: number;
  /** For tests. Defaults to this build's MIGRATIONS. */
  migrations?: MigrationTable;
}

function isRawLesson(value: unknown): value is RawLesson {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function summarize(issues: readonly Issue[]): string {
  const [first] = issues;
  if (!first) return '';
  const more = issues.length - 1;
  return `${describeIssue(first)}${more > 0 ? ` (and ${more} more)` : ''}`;
}

/**
 * What to tell the teacher about objects of kinds this build does not know,
 * written by a newer one: how many there are and what they are called. They
 * are on the pages, but nothing is drawn for them, so without this nobody
 * would know they were there. Nothing to say if there are none.
 */
function unknownKinds(lesson: Lesson): string[] {
  const unknown = lesson.pages.flatMap((page) => page.objects).filter((object) => !isKnownObject(object));
  if (unknown.length === 0) return [];
  const one = unknown.length === 1;
  const kinds = [...new Set(unknown.map((object) => object.type))].sort().join(', ');
  return [
    `This lesson holds ${unknown.length} ${one ? 'object of a kind' : 'objects of kinds'} this version of OpenPresent cannot show (${kinds}). ` +
      `${one ? 'It is' : 'They are'} kept, and saved with the lesson.`,
  ];
}

/**
 * Turns a parsed lesson.json into a checked lesson: upgrades an older version,
 * opens a newer one read-only, and rejects anything else that breaks the format.
 */
export function parseLesson(raw: unknown, options: ParseOptions = {}): OpenedLesson {
  const currentVersion = options.currentVersion ?? FORMAT_VERSION;

  if (!isRawLesson(raw) || raw.format !== FORMAT) {
    throw new LessonFormatError('not-a-lesson', 'This is not an OpenPresent lesson.');
  }
  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new LessonFormatError('invalid', 'This lesson has no usable format version.');
  }

  if (version > currentVersion) {
    const newer = `This lesson was saved by a newer version of OpenPresent (format ${version}).`;
    const result = validateLesson(raw);
    if (!result.ok) {
      throw new LessonFormatError(
        'too-new',
        `${newer} This version cannot read it.`,
        result.issues,
      );
    }
    return {
      lesson: result.value,
      readOnly: true,
      migratedFrom: null,
      warnings: [`${newer} It is open read-only.`, ...unknownKinds(result.value)],
    };
  }

  const upgraded = version < currentVersion;
  const doc = upgraded ? migrate(raw, version, currentVersion, options.migrations ?? MIGRATIONS) : raw;
  const result = validateLesson(doc);
  if (!result.ok) {
    throw new LessonFormatError(
      'invalid',
      `This lesson cannot be opened: ${summarize(result.issues)}.`,
      result.issues,
    );
  }
  return {
    lesson: result.value,
    readOnly: false,
    migratedFrom: upgraded ? version : null,
    warnings: unknownKinds(result.value),
  };
}

/** The lesson.json text for a lesson. Refuses to write anything that breaks the format. */
export function serializeLesson(lesson: Lesson): string {
  if (lesson.formatVersion > FORMAT_VERSION) {
    throw new LessonFormatError(
      'too-new',
      'This lesson was saved by a newer version of OpenPresent and cannot be saved by this one.',
    );
  }
  const result = validateLesson(lesson);
  if (!result.ok) {
    throw new LessonFormatError(
      'invalid',
      `This lesson cannot be saved: ${summarize(result.issues)}.`,
      result.issues,
    );
  }
  return JSON.stringify(lesson);
}
