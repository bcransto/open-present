import { LessonFormatError } from './errors';

/** A parsed lesson.json of some older version, before validation. */
export type RawLesson = Record<string, unknown>;

/** Upgrades a document by exactly one format version. It may change it in place. */
export type Migration = (doc: RawLesson) => RawLesson;

export type MigrationTable = Readonly<Record<number, Migration>>;

/**
 * One function per step: `MIGRATIONS[n]` turns a version-n document into
 * version n + 1. Version 1 is the first format, so there are none yet.
 *
 * When the format changes shape (a rename or a restructure, not a new optional
 * field), bump FORMAT_VERSION, add the step here, and add a fixture for the
 * version being left behind.
 */
export const MIGRATIONS: MigrationTable = {};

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
