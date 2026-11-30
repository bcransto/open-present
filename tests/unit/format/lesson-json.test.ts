import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, LessonFormatError, parseLesson, serializeLesson } from '../../../src/format';
import { MIGRATIONS, migrate } from '../../../src/format/migrate';
import type { MigrationTable, RawLesson } from '../../../src/format/migrate';
import { sampleLesson } from '../../helpers/sample';

function errorCode(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof LessonFormatError) return error.code;
    throw error;
  }
  return undefined;
}

describe('migrate', () => {
  it('has one step for every version before the current one', () => {
    const steps = Object.keys(MIGRATIONS).map(Number).sort((a, b) => a - b);
    expect(steps).toEqual(Array.from({ length: FORMAT_VERSION - 1 }, (_, i) => i + 1));
  });

  it('runs each step once, in order, and stamps the new version', () => {
    const order: number[] = [];
    const migrations: MigrationTable = {
      1: (doc) => {
        order.push(1);
        return { ...doc, name: doc.title, title: undefined };
      },
      2: (doc) => {
        order.push(2);
        return { ...doc, tags: [] };
      },
    };
    const result = migrate({ formatVersion: 1, title: 'Waves' }, 1, 3, migrations);
    expect(order).toEqual([1, 2]);
    expect(result).toEqual({ formatVersion: 3, name: 'Waves', tags: [] });
  });

  it('starts from the version the file is in', () => {
    const migrations: MigrationTable = {
      1: () => {
        throw new Error('step 1 should not run');
      },
      2: (doc) => ({ ...doc, tags: [] }),
    };
    expect(migrate({ formatVersion: 2 }, 2, 3, migrations)).toEqual({ formatVersion: 3, tags: [] });
  });

  it('does nothing when the file is already current', () => {
    const doc: RawLesson = { formatVersion: 3 };
    expect(migrate(doc, 3, 3, {})).toBe(doc);
  });

  it('refuses when a step is missing', () => {
    expect(errorCode(() => migrate({}, 1, 3, { 2: (doc) => doc }))).toBe('unsupported-version');
  });
});

describe('parseLesson', () => {
  it('opens a current lesson as it is', () => {
    const raw = sampleLesson();
    const opened = parseLesson(raw);
    expect(opened.lesson).toBe(raw);
    expect(opened).toMatchObject({ readOnly: false, migratedFrom: null, warnings: [] });
  });

  it('upgrades an older lesson and says which version it came from', () => {
    const raw = { ...sampleLesson(), formatVersion: 1, name: 'Energy Transfer', title: undefined };
    const migrations: MigrationTable = {
      1: (doc) => ({ ...doc, title: doc.name, name: undefined }),
    };
    const opened = parseLesson(raw, { currentVersion: 2, migrations });
    expect(opened.lesson.title).toBe('Energy Transfer');
    expect(opened.lesson.formatVersion).toBe(2);
    expect(opened).toMatchObject({ readOnly: false, migratedFrom: 1, warnings: [] });
  });

  it('opens a newer lesson read-only, with a warning', () => {
    const raw = { ...sampleLesson(), formatVersion: FORMAT_VERSION + 1 };
    const opened = parseLesson(raw);
    expect(opened.readOnly).toBe(true);
    expect(opened.migratedFrom).toBeNull();
    expect(opened.warnings).toHaveLength(1);
    expect(opened.warnings[0]).toContain('read-only');
    expect(opened.lesson.formatVersion).toBe(FORMAT_VERSION + 1);
  });

  it('refuses a newer lesson it cannot make sense of', () => {
    const raw = { ...sampleLesson(), formatVersion: FORMAT_VERSION + 1, pages: { p1: {} } };
    expect(errorCode(() => parseLesson(raw))).toBe('too-new');
  });

  it('refuses things that are not OpenPresent lessons', () => {
    expect(errorCode(() => parseLesson(null))).toBe('not-a-lesson');
    expect(errorCode(() => parseLesson([1, 2]))).toBe('not-a-lesson');
    expect(errorCode(() => parseLesson({ pages: [] }))).toBe('not-a-lesson');
    expect(errorCode(() => parseLesson({ format: 'keynote', formatVersion: 1 }))).toBe('not-a-lesson');
  });

  it('refuses a version that is not a whole number from 1 up', () => {
    for (const formatVersion of [0, -1, 1.5, '1', undefined]) {
      expect(errorCode(() => parseLesson({ ...sampleLesson(), formatVersion }))).toBe('invalid');
    }
  });

  it('refuses a lesson that breaks the format, and says where', () => {
    const raw = sampleLesson();
    raw.pages[0]!.size = [612, -792];
    raw.title = 3 as unknown as string;
    try {
      parseLesson(raw);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(LessonFormatError);
      const formatError = error as LessonFormatError;
      expect(formatError.code).toBe('invalid');
      expect(formatError.issues.map((issue) => issue.path)).toEqual(['title', 'pages[0].size']);
      expect(formatError.message).toBe(
        'This lesson cannot be opened: title must be a string (and 1 more).',
      );
    }
  });
});

describe('serializeLesson', () => {
  it('writes JSON that parses back to the same lesson', () => {
    const lesson = sampleLesson();
    expect(JSON.parse(serializeLesson(lesson))).toEqual(lesson);
  });

  it('refuses to write a lesson that breaks the format', () => {
    const lesson = sampleLesson();
    lesson.pages = [];
    expect(errorCode(() => serializeLesson(lesson))).toBe('invalid');
  });

  it('refuses to write a lesson from a newer version', () => {
    const lesson = { ...sampleLesson(), formatVersion: FORMAT_VERSION + 1 };
    expect(errorCode(() => serializeLesson(lesson))).toBe('too-new');
  });
});
