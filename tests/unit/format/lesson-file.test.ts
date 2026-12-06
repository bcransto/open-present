import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { LessonFormatError, addAsset, assetsOf, isInkObject, readLessonFile, writeLessonFile } from '../../../src/format';
import type { AssetMap, ImageObject, LessonObject } from '../../../src/format';
import { minimalPdf } from '../../helpers/minimal-pdf';
import { sampleLesson, sampleLessonFile } from '../../helpers/sample';

function errorCode(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    if (error instanceof LessonFormatError) return error.code;
    throw error;
  }
  return undefined;
}

describe('saving and reopening a lesson', () => {
  it('gives back the same lesson and the same assets', async () => {
    const file = await sampleLessonFile();
    const before = structuredClone(file.lesson);

    const opened = readLessonFile(writeLessonFile(file));

    expect(opened.lesson).toEqual(before);
    expect([...opened.assets.keys()]).toEqual([...file.assets.keys()]);
    expect([...opened.assets.values()]).toEqual([...file.assets.values()]);
    expect(opened).toMatchObject({ readOnly: false, migratedFrom: null, warnings: [] });
  });

  it('leaves the lesson in memory untouched', async () => {
    const file = await sampleLessonFile();
    const before = structuredClone(file.lesson);
    writeLessonFile(file);
    expect(file.lesson).toEqual(before);
  });

  it('survives a second save and reopen unchanged', async () => {
    const file = await sampleLessonFile();
    const once = writeLessonFile(file);
    const twice = writeLessonFile(readLessonFile(once));
    expect(twice).toEqual(once);
  });

  it('writes the same bytes for the same lesson every time', async () => {
    const first = writeLessonFile(await sampleLessonFile());
    const second = writeLessonFile(await sampleLessonFile());
    expect(second).toEqual(first);
  });

  it('keeps fields it does not know', async () => {
    const file = await sampleLessonFile();
    const lesson = file.lesson as unknown as Record<string, unknown>;
    lesson.author = 'B';
    (file.lesson.pages[0] as unknown as Record<string, unknown>).notes = 'ask about friction';
    (file.lesson.pages[0]!.objects[0] as unknown as Record<string, unknown>).rotation = 15;
    file.lesson.pages[0]!.objects.push({ id: 'o9', type: 'sticker', layer: 'upper', z: 4 });
    const before = structuredClone(file.lesson);

    const opened = readLessonFile(writeLessonFile(file));

    expect(opened.lesson).toEqual(before);
  });

  it('keeps text outside ASCII', async () => {
    const file = await sampleLessonFile();
    file.lesson.title = 'Énergie — 能量 ⚡';
    expect(readLessonFile(writeLessonFile(file)).lesson.title).toBe('Énergie — 能量 ⚡');
  });
});

describe('a file saved by version 1', () => {
  /** The sample lesson as version 1 saved it: its class ink in a list of its own, beside the objects. */
  async function versionOneFile(): Promise<Uint8Array> {
    const file = await sampleLessonFile();
    const [page] = file.lesson.pages;
    const classInk = page!.objects
      .filter(isInkObject)
      .filter((stroke) => stroke.layer === 'class')
      .map(({ id, color, width, points }) => ({ id, color, width, points }));
    const v1Page = { ...page, objects: page!.objects.filter((object) => object.layer !== 'class'), classInk };
    const json = JSON.stringify({ ...file.lesson, formatVersion: 1, pages: [v1Page] });
    const [asset, bytes] = [...file.assets][0]!;
    return zipSync({ 'lesson.json': strToU8(json), [asset]: bytes });
  }

  it('opens as version 2, upgraded, with its class ink on the class layer', async () => {
    const opened = readLessonFile(await versionOneFile());
    expect(opened).toMatchObject({ readOnly: false, migratedFrom: 1, warnings: [] });
    expect(opened.lesson).toEqual((await sampleLessonFile()).lesson);
  });

  it('is saved as version 2, with no classInk', async () => {
    const saved = JSON.parse(strFromU8(unzipSync(writeLessonFile(readLessonFile(await versionOneFile())))['lesson.json']!));
    expect(saved.formatVersion).toBe(2);
    expect(saved.pages[0]).not.toHaveProperty('classInk');
    expect(saved.pages[0].objects.at(-1)).toEqual({ id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#1c2530', width: 3, points: [[300, 400, 0.5], [306, 402, 0.5]] });
  });
});

describe('the .op file layout', () => {
  it('is a zip of lesson.json and the assets it refers to', async () => {
    const file = await sampleLessonFile();
    const [asset] = [...file.assets.keys()];
    const entries = unzipSync(writeLessonFile(file));
    expect(Object.keys(entries).sort()).toEqual([asset, 'lesson.json']);
    expect(entries[asset!]).toEqual(minimalPdf());
  });

  it('leaves out assets no page refers to any more', async () => {
    const file = await sampleLessonFile();
    const orphan = await addAsset(file.assets, minimalPdf(792, 612), 'pdf');
    expect(file.assets.size).toBe(2);

    const opened = readLessonFile(writeLessonFile(file));

    expect(opened.assets.has(orphan)).toBe(false);
    expect(opened.assets.size).toBe(1);
    expect(file.assets.size).toBe(2);
  });

  it('keeps an asset that only a field from a newer build refers to', async () => {
    const file = await sampleLessonFile();
    const film = await addAsset(file.assets, new Uint8Array([1, 2, 3]), 'webm');
    file.lesson.pages[0]!.objects.push({ id: 'o9', type: 'video', layer: 'base', z: 0, src: film } as never);

    const opened = readLessonFile(writeLessonFile(file));

    expect(opened.assets.get(film)).toEqual(new Uint8Array([1, 2, 3]));
  });
});

describe('addAsset', () => {
  it('names an asset by the SHA-256 of its contents', async () => {
    const assets: AssetMap = new Map();
    const path = await addAsset(assets, strToU8('abc'), 'pdf');
    expect(path).toBe('assets/ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.pdf');
    expect(assets.get(path)).toEqual(strToU8('abc'));
  });

  it('stores the same file once', async () => {
    const assets: AssetMap = new Map();
    const first = await addAsset(assets, minimalPdf(), 'pdf');
    const second = await addAsset(assets, minimalPdf(), '.PDF');
    expect(second).toBe(first);
    expect(assets.size).toBe(1);
  });

  it('stores different files separately', async () => {
    const assets: AssetMap = new Map();
    const portrait = await addAsset(assets, minimalPdf(612, 792), 'pdf');
    const landscape = await addAsset(assets, minimalPdf(792, 612), 'pdf');
    expect(landscape).not.toBe(portrait);
    expect(assets.size).toBe(2);
  });

  it('refuses an extension that could escape the assets folder', async () => {
    await expect(addAsset(new Map(), minimalPdf(), 'pdf/../x')).rejects.toThrow();
  });
});

describe('opening a file that is not a good lesson', () => {
  it('refuses bytes that are not a zip', () => {
    expect(errorCode(() => readLessonFile(strToU8('%PDF-1.4 not a zip')))).toBe('not-a-lesson');
    expect(errorCode(() => readLessonFile(new Uint8Array()))).toBe('not-a-lesson');
  });

  it('refuses a zip with no lesson.json', () => {
    const zip = zipSync({ 'readme.txt': strToU8('hello') });
    expect(errorCode(() => readLessonFile(zip))).toBe('not-a-lesson');
  });

  it('refuses a lesson.json that is not JSON', () => {
    const zip = zipSync({ 'lesson.json': strToU8('{ "format": ') });
    expect(errorCode(() => readLessonFile(zip))).toBe('not-a-lesson');
  });

  it('refuses a lesson.json that breaks the format', () => {
    const lesson = sampleLesson();
    lesson.pages = [];
    const zip = zipSync({ 'lesson.json': strToU8(JSON.stringify(lesson)) });
    expect(errorCode(() => readLessonFile(zip))).toBe('invalid');
  });

  it('opens a lesson whose background file is missing, with a warning', () => {
    const lesson = sampleLesson();
    const zip = zipSync({ 'lesson.json': strToU8(JSON.stringify(lesson)) });
    const opened = readLessonFile(zip);
    expect(opened.lesson).toEqual(lesson);
    expect(opened.warnings).toEqual([
      'A page background (assets/3f9a0c.pdf) is missing from this lesson file.',
    ]);
  });

  it('opens a lesson with a picture missing, with a warning, said once however many times the picture is placed', () => {
    const lesson = sampleLesson();
    lesson.pages[0]!.background = null;
    lesson.pages[0]!.objects.push(picture('o7', 'assets/0a1b2c.png'), picture('o8', 'assets/0a1b2c.png'), picture('o9', 'assets/4d5e6f.svg'));
    const opened = readLessonFile(zipSync({ 'lesson.json': strToU8(JSON.stringify(lesson)) }));
    expect(opened.lesson).toEqual(lesson);
    expect(opened.warnings).toEqual([
      'A picture (assets/0a1b2c.png) is missing from this lesson file.',
      'A picture (assets/4d5e6f.svg) is missing from this lesson file.',
    ]);
  });
});

/** A picture that shows a file, 40 points square. */
const picture = (id: string, asset: string): ImageObject => ({ id, type: 'image', layer: 'middle', z: 9, x: 10, y: 10, width: 40, height: 40, asset });

describe('the files a lesson’s objects name', () => {
  it('are a picture’s one file, and none for text, a shape or ink', () => {
    const [text, shape, ink] = sampleLesson().pages[0]!.objects;
    for (const object of [text!, shape!, ink!]) expect(assetsOf(object), object.type).toEqual([]);
    expect(assetsOf(picture('o7', 'assets/0a1b2c.png'))).toEqual(['assets/0a1b2c.png']);
  });

  it('are none that this version knows of, for a kind of object from a newer one', () => {
    const film = { id: 'o9', type: 'video', layer: 'base', z: 0, src: 'assets/a.webm' } as LessonObject;
    expect(assetsOf(film)).toEqual([]);
  });

  it('are kept on saving, each once however many pictures show it, and open with no warning', async () => {
    const file = await sampleLessonFile();
    const png = await addAsset(file.assets, new Uint8Array([137, 80, 78, 71]), 'png');
    expect(await addAsset(file.assets, new Uint8Array([137, 80, 78, 71]), 'png')).toBe(png);
    file.lesson.pages[0]!.objects.push(picture('o7', png), picture('o8', png));

    const bytes = writeLessonFile(file);
    const inTheZip = Object.keys(unzipSync(bytes)).filter((name) => name.endsWith('.png'));
    expect(inTheZip).toEqual([png]);
    const opened = readLessonFile(bytes);
    expect(opened.assets.get(png)).toEqual(new Uint8Array([137, 80, 78, 71]));
    expect(opened.warnings).toEqual([]);
  });

  it('are left out on saving once no picture shows them', async () => {
    const file = await sampleLessonFile();
    const png = await addAsset(file.assets, new Uint8Array([137, 80, 78, 71]), 'png');
    expect(Object.keys(unzipSync(writeLessonFile(file)))).not.toContain(png);
  });
});
