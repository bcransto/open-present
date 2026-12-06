import { describe, expect, it } from 'vitest';
import { CLIP_FORMAT, CLIP_VERSION, FORMAT_VERSION, LessonFormatError, clipAssets, clipOf, parseClip, serializeClip } from '../../../src/format';
import type { AssetMap, Clip, LessonObject, Page } from '../../../src/format';
import { sampleLesson } from '../../helpers/sample';

/** No files: none of the objects these tests copy needs one. */
const noFiles: AssetMap = new Map();

/** Makes everything inside a value impossible to alter, so that any attempt to throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
  return value;
}

/** The sample page, over a PDF: a hidden text box `o1`, a button `o2` that shows it, a stroke of ink `o3`, and class ink `k1`. */
const page = (): Page => deepFreeze(sampleLesson().pages[0]!);

/** The text of a clip of the sample page's text box and button, parsed again so that a test can damage it. */
function raw(): { format: unknown; formatVersion: unknown; lesson: { formatVersion: number; pages: Array<Record<string, unknown> & { objects: Array<Record<string, unknown>> }> } } {
  const from = page();
  return JSON.parse(serializeClip(clipOf(from, from.objects.slice(0, 2), noFiles)));
}

/** What reading a damaged clip says is wrong with it. */
const whyNot = (value: unknown): string => {
  const read = parseClip(typeof value === 'string' ? value : JSON.stringify(value));
  return read.ok ? 'nothing' : read.why;
};

describe('a clip', () => {
  it('has a name and a version of its own, and holds a lesson of one page in the format of the day', () => {
    const from = page();
    const clip = clipOf(from, from.objects.slice(0, 2), noFiles);

    expect(clip.format).toBe('openpresent-clip');
    expect(clip.format).toBe(CLIP_FORMAT);
    expect(clip.formatVersion).toBe(1);
    expect(clip.formatVersion).toBe(CLIP_VERSION);
    expect(clip.lesson).toMatchObject({ format: 'openpresent', formatVersion: FORMAT_VERSION, title: '' });
    expect(clip.lesson.pages).toHaveLength(1);
  });

  it('holds the objects as they are, on a page the size of the one they came from, and not what was behind them', () => {
    const from = page();
    const [held] = clipOf(from, from.objects.slice(0, 2), noFiles).lesson.pages;

    expect(held!.objects).toEqual(from.objects.slice(0, 2));
    expect(held!.size).toEqual([612, 792]);
    expect(held!.background).toBeNull();
    // The page it came from is frozen: it was not altered to make the clip.
    expect(from.background).not.toBeNull();
  });

  it('comes back from its text as it went in', () => {
    const from = page();
    const clip = clipOf(from, from.objects, noFiles);
    const read = parseClip(serializeClip(clip));

    expect(read).toEqual({ ok: true, clip });
  });

  it('is written as one line of JSON that starts with its name and version', () => {
    const from = page();
    const text = serializeClip(clipOf(from, from.objects.slice(0, 1), noFiles));
    expect(text.startsWith('{"format":"openpresent-clip","formatVersion":1,"lesson":{"format":"openpresent",')).toBe(true);
    expect(text).not.toContain('\n');
  });

  it('is not written if what it holds would not open as a lesson', () => {
    const from = page();
    const broken = { ...from.objects[0]!, fontSize: 0 } as LessonObject;
    expect(() => serializeClip(clipOf(from, [broken], noFiles))).toThrow(LessonFormatError);
    // The same id twice, which no lesson may hold.
    expect(() => serializeClip(clipOf(from, [from.objects[0]!, from.objects[0]!], noFiles))).toThrow(LessonFormatError);
  });
});

describe('reading a clip', () => {
  it('passes over anything that is not a clip at all', () => {
    expect(whyNot('')).toBe('not-a-clip');
    expect(whyNot('Kinetic energy')).toBe('not-a-clip');
    expect(whyNot('{"format":"openpresent-clip"')).toBe('not-a-clip');
    expect(whyNot([1, 2, 3])).toBe('not-a-clip');
    expect(whyNot(null)).toBe('not-a-clip');
    expect(whyNot({ format: 'something-else', formatVersion: 1 })).toBe('not-a-clip');
    // A whole lesson is not a clip either.
    expect(whyNot(sampleLesson())).toBe('not-a-clip');
  });

  it('refuses a clip with no usable version, or with no lesson in it', () => {
    expect(whyNot({ ...raw(), formatVersion: undefined })).toBe('invalid');
    expect(whyNot({ ...raw(), formatVersion: '1' })).toBe('invalid');
    expect(whyNot({ ...raw(), formatVersion: 0 })).toBe('invalid');
    expect(whyNot({ ...raw(), formatVersion: 1.5 })).toBe('invalid');
    expect(whyNot({ ...raw(), lesson: undefined })).toBe('invalid');
    expect(whyNot({ ...raw(), lesson: 'a lesson' })).toBe('invalid');
  });

  it('refuses whatever opening a file would refuse', () => {
    const damaged = (damage: (object: Record<string, unknown>, clip: ReturnType<typeof raw>) => void): string => {
      const clip = raw();
      damage(clip.lesson.pages[0]!.objects[0]!, clip);
      return whyNot(clip);
    };

    expect(damaged((object) => (object.fontSize = 0))).toBe('invalid');
    expect(damaged((object) => delete object.id)).toBe('invalid');
    expect(damaged((object) => (object.layer = 'nowhere'))).toBe('invalid');
    expect(damaged((object) => (object.color = 'red'))).toBe('invalid');
    expect(damaged((object) => (object.locked = 'yes'))).toBe('invalid');
    expect(damaged((object) => (object.onTap = { toggle: 'o2' }))).toBe('invalid');
    // Two objects with one id.
    expect(damaged((object) => (object.id = 'o2'))).toBe('invalid');
    expect(damaged((_object, clip) => (clip.lesson.pages[0]!.objects = 'none' as never))).toBe('invalid');
    expect(damaged((_object, clip) => (clip.lesson.pages[0]!.size = [0, 792]))).toBe('invalid');
  });

  it('refuses a clip that holds more than one page, or none', () => {
    const two = raw();
    two.lesson.pages.push({ id: 'p2', size: [612, 792], background: null, objects: [] });
    expect(whyNot(two)).toBe('invalid');

    const none = raw();
    none.lesson.pages = [];
    expect(whyNot(none)).toBe('invalid');
  });

  it('says so when the clip, or the lesson in it, is from a newer version than this one', () => {
    expect(whyNot({ ...raw(), formatVersion: CLIP_VERSION + 1 })).toBe('too-new');

    const newerLesson = raw();
    newerLesson.lesson.formatVersion = FORMAT_VERSION + 1;
    expect(whyNot(newerLesson)).toBe('too-new');
  });

  it('brings a lesson of an older version up to date, as opening a file does', () => {
    const older = raw();
    const [held] = older.lesson.pages;
    older.lesson.formatVersion = 1;
    held!.classInk = [{ id: 'k1', color: '#1c2530', width: 3, points: [[300, 400, 0.5]] }];

    const read = parseClip(JSON.stringify(older));
    expect(read.ok).toBe(true);
    const clip = (read as { clip: Clip }).clip;
    expect(clip.lesson.formatVersion).toBe(FORMAT_VERSION);
    expect(clip.lesson.pages[0]!.objects.map((object) => [object.id, object.layer])).toEqual([
      ['o1', 'middle'],
      ['o2', 'middle'],
      ['k1', 'class'],
    ]);
  });

  it('keeps an object of a kind this version does not know, as opening a file does, and passes over a field beside the lesson that it does not know', () => {
    const newer = raw();
    newer.lesson.pages[0]!.objects.push({ id: 'o7', type: 'sticker', layer: 'upper', z: 4, glitter: true });
    (newer as Record<string, unknown>).wrapping = 'paper';

    const read = parseClip(JSON.stringify(newer));
    expect(read.ok).toBe(true);
    const clip = (read as { clip: Clip }).clip;
    expect(clip.lesson.pages[0]!.objects[2]).toEqual({ id: 'o7', type: 'sticker', layer: 'upper', z: 4, glitter: true });
    expect(clip).not.toHaveProperty('wrapping');
  });
});

describe('the files a clip carries', () => {
  const png = new Uint8Array([137, 80, 78, 71, 0, 255, 254, 7]);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const picture = (id: string, asset: string): LessonObject => ({ id, type: 'image', layer: 'middle', z: 9, x: 10, y: 10, width: 40, height: 40, asset }) as LessonObject;
  /** A lesson's files: two pictures' and the PDF behind the page. */
  const files = (): AssetMap => new Map([['assets/0a1b2c.png', png], ['assets/4d5e6f.svg', svg], ['assets/3f9a0c.pdf', new Uint8Array([37, 80, 68, 70])]]);

  it('are the files its pictures show, each once, and nothing else of the lesson’s', () => {
    const from = page();
    const clip = clipOf(from, [from.objects[0]!, picture('o7', 'assets/0a1b2c.png'), picture('o8', 'assets/0a1b2c.png')], files());
    expect(Object.keys(clip.assets!)).toEqual(['assets/0a1b2c.png']);
    expect([...clipAssets(clip)]).toEqual([['assets/0a1b2c.png', png]]);
  });

  it('come back from its text byte for byte', () => {
    const from = page();
    const clip = clipOf(from, [picture('o7', 'assets/0a1b2c.png'), picture('o8', 'assets/4d5e6f.svg')], files());
    const text = serializeClip(clip);
    expect(text).not.toContain('\n');
    const read = parseClip(text);
    expect(read).toEqual({ ok: true, clip });
    expect([...clipAssets((read as { clip: Clip }).clip)]).toEqual([['assets/0a1b2c.png', png], ['assets/4d5e6f.svg', svg]]);
  });

  it('are not there at all when nothing copied needs a file, so such a clip is written as it always was', () => {
    const from = page();
    const clip = clipOf(from, from.objects.slice(0, 2), files());
    expect(clip).not.toHaveProperty('assets');
    expect(serializeClip(clip)).toBe(serializeClip(clipOf(from, from.objects.slice(0, 2), noFiles)));
    expect(serializeClip(clip).endsWith(']}]}}')).toBe(true);
    expect(clipAssets(clip).size).toBe(0);
  });

  it('leave out a file that is missing from the lesson: the picture goes without it', () => {
    const from = page();
    const clip = clipOf(from, [picture('o7', 'assets/aaaaaa.png')], files());
    expect(clip).not.toHaveProperty('assets');
    expect(parseClip(serializeClip(clip))).toEqual({ ok: true, clip });
  });

  it('are given only where an object in the clip names them, whatever else a clip was made to carry', () => {
    const from = page();
    const made = JSON.parse(serializeClip(clipOf(from, [picture('o7', 'assets/0a1b2c.png')], files())));
    made.assets['assets/eeeeee.png'] = 'AAAA';
    const read = parseClip(JSON.stringify(made));
    expect(read.ok).toBe(true);
    expect([...clipAssets((read as { clip: Clip }).clip).keys()]).toEqual(['assets/0a1b2c.png']);
  });

  it('are refused, and the clip with them, when they are not set out as files inside assets/ in base64', () => {
    const from = page();
    const made = (): { assets: unknown } => JSON.parse(serializeClip(clipOf(from, [picture('o7', 'assets/0a1b2c.png')], files())));
    const damaged: Array<[what: string, assets: unknown]> = [
      ['a list', ['AAAA']],
      ['text', 'AAAA'],
      ['nothing', null],
      ['a file outside assets/', { '../secrets.png': 'AAAA' }],
      ['a file in a folder inside assets/', { 'assets/more/0a1b2c.png': 'AAAA' }],
      ['bytes that are not text', { 'assets/0a1b2c.png': [137, 80] }],
      ['text that is not base64', { 'assets/0a1b2c.png': 'not base64!' }],
      ['base64 cut short', { 'assets/0a1b2c.png': 'AAA' }],
    ];
    for (const [what, assets] of damaged) expect(whyNot({ ...made(), assets }), what).toBe('invalid');
  });
});
