import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, LessonFormatError, parseLesson, serializeLesson } from '../../../src/format';
import type { LessonObject } from '../../../src/format';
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

describe('from version 1 to version 2', () => {
  /** A page of version 1: two objects, and class ink as a list of its own. */
  const versionOne = (): RawLesson => ({
    format: 'openpresent',
    formatVersion: 1,
    title: 'Waves',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', shape: 'rect', layer: 'middle', z: 0, x: 10, y: 10, width: 50, height: 20, fill: null, stroke: '#1c2530', strokeWidth: 1 },
          { id: 'o2', type: 'ink', layer: 'upper', z: 0, color: '#c0392b', width: 3, points: [[1, 2, 0.5]] },
        ],
        classInk: [
          { id: 'k1', color: '#0b6e8f', width: 6, points: [[300, 400, 0.5], [306, 402, 0.7]] },
          { id: 'k4', color: '#ffd60a80', width: 14, points: [[20, 30, 0.5]], smoothing: 0.3 },
        ],
        notes: 'ask about friction',
      },
      { id: 'p2', size: [792, 612], background: null, objects: [], classInk: [] },
    ],
  });

  it('makes each stroke of class ink an ink object on the class layer, in the order drawn, after the page’s objects', () => {
    const [first, second] = (migrate(versionOne(), 1, 2).pages as Array<Record<string, unknown>>);
    expect(first!.objects).toEqual([
      { id: 'o1', type: 'shape', shape: 'rect', layer: 'middle', z: 0, x: 10, y: 10, width: 50, height: 20, fill: null, stroke: '#1c2530', strokeWidth: 1 },
      { id: 'o2', type: 'ink', layer: 'upper', z: 0, color: '#c0392b', width: 3, points: [[1, 2, 0.5]] },
      { id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#0b6e8f', width: 6, points: [[300, 400, 0.5], [306, 402, 0.7]] },
      { id: 'k4', type: 'ink', layer: 'class', z: 1, color: '#ffd60a80', width: 14, points: [[20, 30, 0.5]], smoothing: 0.3 },
    ]);
    expect(second!.objects).toEqual([]);
  });

  it('writes the fields of a stroke in the order a stroke drawn in class has them, with any it does not know after', () => {
    const page = (migrate(versionOne(), 1, 2).pages as Array<{ objects: object[] }>)[0]!;
    expect(Object.keys(page.objects[3]!)).toEqual(['id', 'type', 'layer', 'z', 'color', 'width', 'points', 'smoothing']);
  });

  it('takes away classInk, and keeps every other field of the page', () => {
    const [first, second] = (migrate(versionOne(), 1, 2).pages as Array<Record<string, unknown>>);
    expect(first).not.toHaveProperty('classInk');
    expect(second).not.toHaveProperty('classInk');
    expect(first!.notes).toBe('ask about friction');
    expect(Object.keys(first!)).toEqual(['id', 'size', 'background', 'objects', 'notes']);
  });

  it('stamps the new version', () => {
    expect(migrate(versionOne(), 1, 2).formatVersion).toBe(2);
  });

  it('opens a version 1 lesson as a version 2 one that the validator accepts, and says it was upgraded', () => {
    const opened = parseLesson(versionOne());
    expect(opened).toMatchObject({ readOnly: false, migratedFrom: 1, warnings: [] });
    expect(opened.lesson.formatVersion).toBe(2);
    expect(opened.lesson.pages[0]!.objects.map((object) => `${object.id} ${object.layer}`)).toEqual(['o1 middle', 'o2 upper', 'k1 class', 'k4 class']);
  });

  it('refuses a version 1 page whose class ink is not a list, and says where', () => {
    const raw = versionOne();
    (raw.pages as Array<Record<string, unknown>>)[1]!.classInk = 'none';
    try {
      parseLesson(raw);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(LessonFormatError);
      expect((error as LessonFormatError).code).toBe('invalid');
      expect((error as LessonFormatError).message).toBe('This lesson cannot be opened: pages[1].classInk must be a list.');
    }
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

  it('says so when the lesson holds objects of a kind this version cannot show, which it keeps', () => {
    const raw = sampleLesson();
    const sticker = { id: 'o7', type: 'sticker', layer: 'upper', z: 4, glitter: true } as LessonObject;
    raw.pages[0]!.objects.push(sticker);
    const one = parseLesson(raw);
    expect(one.warnings).toEqual([
      'This lesson holds 1 object of a kind this version of OpenPresent cannot show (sticker). It is kept, and saved with the lesson.',
    ]);
    expect(one.lesson.pages[0]!.objects[4]).toBe(sticker);
    expect(one.readOnly).toBe(false);

    raw.pages[0]!.objects.push({ id: 'o8', type: 'video', layer: 'base', z: 0 } as LessonObject, { id: 'o9', type: 'sticker', layer: 'upper', z: 5 } as LessonObject);
    expect(parseLesson(raw).warnings).toEqual([
      'This lesson holds 3 objects of kinds this version of OpenPresent cannot show (sticker, video). They are kept, and saved with the lesson.',
    ]);
  });

  it('says both things of a newer lesson that holds such objects', () => {
    const raw = { ...sampleLesson(), formatVersion: FORMAT_VERSION + 1 };
    raw.pages[0]!.objects.push({ id: 'o7', type: 'sticker', layer: 'upper', z: 4 } as LessonObject);
    const opened = parseLesson(raw);
    expect(opened.warnings).toHaveLength(2);
    expect(opened.warnings[0]).toContain('read-only');
    expect(opened.warnings[1]).toContain('1 object of a kind this version of OpenPresent cannot show (sticker)');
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
