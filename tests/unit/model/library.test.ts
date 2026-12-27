import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { clipAssets, readLessonFile, validateLesson, writeLessonFile } from '../../../src/format';
import type { ImageObject, LessonFile, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import {
  LessonDocument,
  blankLesson,
  clipOfItem,
  edit,
  fileForItem,
  itemFileName,
  itemNameOf,
  isItemFile,
  libraryItemOf,
  readLibraryItem,
  takenAs,
} from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { measureText } from '../../helpers/editing';
import { groupsLessonFile } from '../../helpers/groups';
import { picturesLessonFile } from '../../helpers/pictures-lesson';

/**
 * A library item: what saving objects to the library makes of them, what a
 * file found in the library folder is read as, and what placing an item puts
 * on a page. No folder is needed for any of it.
 */

/** The item that saving these objects of a lesson's page makes, by the copy the app takes of them first. */
function saved(file: LessonFile, pageNumber: number, name: string, ...ids: string[]): LessonFile {
  const clip = edit.copyObjects(file.lesson.pages[pageNumber - 1]!, ids, file.assets);
  const item = clip && libraryItemOf(clip, name, measureText);
  if (!item) throw new Error('There was nothing to save.');
  return item;
}

const only = (item: LessonFile): Page => item.lesson.pages[0]!;

describe('saving objects as a library item', () => {
  it('makes an ordinary lesson of one page, named as the item is, with the objects at its corner', async () => {
    const item = saved(await allObjectsLessonFile(), 1, 'Reveal button', 'o6', 'o5');
    expect(validateLesson(item.lesson)).toMatchObject({ ok: true });
    expect(item.lesson).toMatchObject({ format: 'openpresent', formatVersion: 2, title: 'Reveal button' });
    expect(item.lesson.pages).toHaveLength(1);
    expect(only(item)).toMatchObject({ id: 'p1', background: null });

    // The button was at 100, 320 and its answer at 230, 326.
    const [button, answer] = only(item).objects as [ShapeObject, TextObject];
    expect(button).toMatchObject({ id: 'o1', x: 0, y: 0, width: 110, height: 34, layer: 'middle', z: 0 });
    expect(answer).toMatchObject({ id: 'o2', x: 130, y: 6, layer: 'middle', z: 1 });
  });

  it('has a page the size of what was saved, in whole points, with at least half a point to spare', async () => {
    const file = await allObjectsLessonFile();
    // The button is 110 by 34. Its answer, 207 across, ends 337 from the button's left edge.
    expect(only(saved(file, 1, 'Two', 'o5', 'o6')).size).toEqual([338, 35]);
    expect(only(saved(file, 1, 'One', 'o5')).size).toEqual([111, 35]);
    // A level line covers no height at all, and a page has to have some.
    expect(only(saved(file, 2, 'Line', 'o16')).size).toEqual([301, 1]);
  });

  it('keeps a text box that hugs its words as wide as they are, on the page made for it', async () => {
    const item = saved(await allObjectsLessonFile(), 2, 'Heading', 'o14');
    // 22 letters of 18 points each.
    expect(only(item).objects[0]).toMatchObject({ x: 0, y: 0, width: 396, autoWidth: true });
    expect(only(item).size[0]).toBe(397);
  });

  it('is made of copies, as a paste is: a button shows the answer saved with it, and nothing is locked or moved in class', async () => {
    const file = await allObjectsLessonFile();
    const doc = new LessonDocument(file);
    doc.execute(edit.setLocked(doc.lesson.pages[0]!, ['o5'], true)!);
    doc.execute(edit.moveInClass(doc.lesson.pages[0]!, ['o6'], 5, 5, measureText)!);
    const [button, answer] = only(saved({ lesson: doc.lesson, assets: file.assets }, 1, 'Reveal', 'o5', 'o6')).objects;
    expect(button!.onTap).toEqual({ toggle: ['o2'] });
    expect(button).not.toHaveProperty('locked');
    expect(answer).toMatchObject({ hidden: true, x: 130, y: 6 });
    expect(answer).not.toHaveProperty('movedInClass');
    // A button saved without its answer shows nothing: a copy never reaches back to the page it came from.
    expect(only(saved(file, 1, 'Alone', 'o5')).objects[0]).not.toHaveProperty('onTap');
  });

  it('keeps a group together as a group of its own, and a member saved alone is in none', async () => {
    const file = await groupsLessonFile();
    const item = saved(file, 1, 'Boxed words', 'o2', 'o3', 'o4');
    expect(only(item).objects.map((object) => object.group)).toEqual(['g1', 'g1', 'g1']);
    expect(only(saved(file, 1, 'Box', 'o2')).objects[0]).not.toHaveProperty('group');
  });

  it('takes the files its pictures need, each once, and no others', async () => {
    const file = await picturesLessonFile();
    const item = saved(file, 1, 'Pictures', 'o2', 'o3', 'o7');
    const [first, second, third] = only(item).objects as [ImageObject, ImageObject, ImageObject];
    expect(second.asset).toBe(first.asset);
    expect([...item.assets.keys()].sort()).toEqual([first.asset, third.asset].sort());
    expect(item.assets.get(first.asset)).toEqual(file.assets.get(first.asset));
    // Written and read back, it is a lesson with nothing missing.
    expect(readLessonFile(writeLessonFile(item)).warnings).toEqual([]);
  });

  it('has nothing to save for class ink alone', async () => {
    const file = await allObjectsLessonFile();
    const clip = edit.copyObjects(file.lesson.pages[0]!, ['o5'], file.assets)!;
    const inkOnly = { ...clip, lesson: { ...clip.lesson, pages: [{ ...clip.lesson.pages[0]!, objects: [file.lesson.pages[0]!.objects.find((object) => object.id === 'k1')!] }] } };
    expect(libraryItemOf(inkOnly, 'Ink', measureText)).toBeNull();
  });
});

describe('reading a file from the library folder', () => {
  it('reads an item back as the lesson that was saved', async () => {
    const item = saved(await picturesLessonFile(), 1, 'Disc', 'o7');
    const read = readLibraryItem(writeLessonFile(item));
    expect(read).toEqual({ ok: true, item: { lesson: item.lesson, assets: item.assets } });
  });

  it('takes any lesson of one page for an item, whoever made it', () => {
    const { lesson } = blankLesson();
    const box: LessonObject = { id: 'o1', type: 'shape', shape: 'rect', layer: 'middle', z: 0, x: 40, y: 40, width: 50, height: 50, fill: null, stroke: '#000000', strokeWidth: 1 };
    const file: LessonFile = { lesson: { ...lesson, pages: [{ ...lesson.pages[0]!, objects: [box] }] }, assets: new Map() };
    expect(readLibraryItem(writeLessonFile(file))).toMatchObject({ ok: true });
  });

  it('says why a file is no item, and throws nothing', async () => {
    const whyNot = (bytes: Uint8Array): string => {
      const read = readLibraryItem(bytes);
      return read.ok ? 'It was read.' : read.why;
    };
    expect(whyNot(strToU8('not a zip'))).toBe('This file is not an OpenPresent lesson (it is not a zip archive).');
    expect(whyNot(writeLessonFile(await allObjectsLessonFile()))).toBe('It is a lesson of 2 pages. A library item has one.');
    expect(whyNot(writeLessonFile(blankLesson()))).toBe('There is nothing on its page to place.');

    const newer = { ...blankLesson().lesson, formatVersion: 99 };
    expect(whyNot(zipSync({ 'lesson.json': strToU8(JSON.stringify(newer)) }))).toBe('It was saved by a newer version of OpenPresent.');
  });
});

describe('a lesson file in the folder that cannot be an item', () => {
  /** A zip with a lesson in it and a file whose packed bytes are spoilt, so that unpacking that file fails. */
  function withASpoiltFile(lesson: object): Uint8Array {
    const zip = zipSync({ 'lesson.json': strToU8(JSON.stringify(lesson)), 'assets/big.pdf': [new Uint8Array(4000).fill(7), { level: 9 }] });
    const name = strToU8('assets/big.pdf');
    const at = zip.findIndex((_, start) => name.every((byte, index) => zip[start + index] === byte));
    // The first byte of what is packed says how it is packed. This is a way that does not exist.
    zip[at + name.length] = 0x07;
    return zip;
  }

  it('is refused from its lesson alone, without any of the files it carries being unpacked', async () => {
    const { lesson } = await allObjectsLessonFile();
    const spoilt = withASpoiltFile(lesson);
    // Opened as a lesson, every file is unpacked, and this one cannot be.
    expect(() => readLessonFile(spoilt)).toThrow('it is not a zip archive');
    expect(readLibraryItem(spoilt)).toEqual({ ok: false, why: 'It is a lesson of 2 pages. A library item has one.' });
    expect(readLibraryItem(withASpoiltFile({ ...lesson, formatVersion: 99 }))).toEqual({ ok: false, why: 'It was saved by a newer version of OpenPresent.' });
    expect(readLibraryItem(withASpoiltFile(blankLesson().lesson))).toEqual({ ok: false, why: 'There is nothing on its page to place.' });
  });
});

describe('placing a library item', () => {
  it('is a paste of what its page holds: new ids, its links kept, and its files brought along', async () => {
    const item = saved(await picturesLessonFile(), 1, 'Button', 'o8', 'o9');
    const clip = clipOfItem(item);
    expect([...clipAssets(clip).keys()].sort()).toEqual([...item.assets.keys()].sort());

    const doc = new LessonDocument(blankLesson());
    doc.execute(edit.addShape(doc.lesson.pages[0]!, doc.newId('o'), { shape: 'rect', fill: null, stroke: '#000000', strokeWidth: 1 }, { x: 5, y: 5, width: 9, height: 9 }));
    doc.execute(edit.pasteObjects(doc.lesson.pages[0]!, clip, (kind) => doc.newId(kind), measureText)!);
    const [, button, shown] = doc.lesson.pages[0]!.objects as [LessonObject, ImageObject, ImageObject];
    // The item's own ids are o1 and o2, and the lesson already had an o1.
    expect(button).toMatchObject({ id: 'o2', x: 0, y: 10, onTap: { toggle: ['o3'] } });
    expect(shown).toMatchObject({ id: 'o3', x: 90, y: 0, hidden: true });
    expect(doc.undoLabel).toBe('Paste');
  });
});

describe('an item made of something that jumps or opens a web link', () => {
  it('loses a jump to a chosen page, which is not in the library, and keeps every other jump and a link', async () => {
    const doc = new LessonDocument(await allObjectsLessonFile());
    const page = () => doc.lesson.pages[0]!;
    const object = (id: string): LessonObject => page().objects.find((each) => each.id === id)!;
    doc.execute(edit.setJump(doc.lesson, page(), object('o7'), { to: 'page', page: 'p2' })!);
    doc.execute(edit.setJump(doc.lesson, page(), object('o9'), { to: 'back' })!);
    doc.execute(edit.setLink(page(), object('o12'), 'https://example.com/')!);

    const item = libraryItemOf(edit.copyObjects(page(), ['o7', 'o9', 'o12'], doc.assets)!, 'Buttons', measureText)!;
    const held = item.lesson.pages[0]!.objects;
    expect(held.map((each) => [each.jump ?? null, each.link ?? null])).toEqual([
      [null, null],
      [{ to: 'back' }, null],
      [null, 'https://example.com/'],
    ]);
    // And it is a lesson that opens.
    expect(readLibraryItem(writeLessonFile(item))).toMatchObject({ ok: true });
  });

  it('placed, brings no jump to a chosen page even if its file was written elsewhere with one', async () => {
    const made = libraryItemOf(edit.copyObjects((await allObjectsLessonFile()).lesson.pages[0]!, ['o7'], new Map())!, 'Elsewhere', measureText)!;
    const page = made.lesson.pages[0]!;
    const item: LessonFile = { ...made, lesson: { ...made.lesson, pages: [{ ...page, objects: page.objects.map((each) => ({ ...each, jump: { to: 'page' as const, page: 'p1' } })) }] } };

    const doc = new LessonDocument(blankLesson());
    doc.execute(edit.placeObjects(doc.lesson.pages[0]!, clipOfItem(item), [10, 10], (kind) => doc.newId(kind), measureText)!);
    doc.execute(edit.pasteObjects(doc.lesson.pages[0]!, clipOfItem(item), (kind) => doc.newId(kind), measureText)!);
    for (const placed of doc.lesson.pages[0]!.objects) expect(placed).not.toHaveProperty('jump');
  });
});

describe('an item’s name and its file’s', () => {
  it('is the name with .op after it', () => {
    expect(itemFileName('Number line')).toBe('Number line.op');
    expect(itemNameOf('Number line.op')).toBe('Number line');
  });

  it('has a dash for each character a file name cannot hold, and no dot or space at the front', () => {
    expect(itemFileName('Fractions 1/2: halves?')).toBe('Fractions 1-2- halves-.op');
    expect(itemFileName('  .hidden ')).toBe('hidden.op');
  });

  it('is no name at all when nothing is left of it', () => {
    expect(itemFileName('')).toBeNull();
    expect(itemFileName('   ')).toBeNull();
    expect(itemFileName('..')).toBeNull();
  });

  it('counts a file as an item’s by its ending, and passes over the hidden files a Mac leaves', () => {
    expect(isItemFile('Arrow.op')).toBe(true);
    expect(isItemFile('Arrow.OP')).toBe(true);
    expect(isItemFile('Arrow.pdf')).toBe(false);
    expect(isItemFile('._Arrow.op')).toBe(false);
    expect(isItemFile('.DS_Store')).toBe(false);
  });

  it('is taken by a file of the same name, whatever its capitals, as a Mac’s folder has it', () => {
    const files = ['Arrow.op', 'Number line.op'];
    expect(takenAs(files, 'arrow.OP')).toBe('Arrow.op');
    expect(takenAs(files, 'Number line.op')).toBe('Number line.op');
    expect(takenAs(files, 'Arrows.op')).toBeNull();
    // An é typed as one character and one made of an e and an accent are the same name to a Mac.
    expect(takenAs(['Café.op'], 'Café.op')).toBe('Café.op');
  });
});

describe('the file an item is saved in', () => {
  const files = ['Arrow.op', 'Number line.op'];

  it('is one of its name, when no item has that name', () => {
    expect(fileForItem(files, 'Halves: 1/2', 'refuse')).toEqual({ ok: true, fileName: 'Halves- 1-2.op' });
  });

  it('is none for a name with nothing in it', () => {
    expect(fileForItem(files, '  ', 'refuse')).toEqual({ ok: false, why: 'no-name' });
    expect(fileForItem(files, '  ', 'replace')).toEqual({ ok: false, why: 'no-name' });
  });

  it('is never the file of an item that has the name, whatever its capitals, unless that is to be replaced', () => {
    expect(fileForItem(files, 'arrow', 'refuse')).toEqual({ ok: false, why: 'taken', fileName: 'Arrow.op' });
    // Replaced, it keeps the file it had, and so the name as it was written.
    expect(fileForItem(files, 'arrow', 'replace')).toEqual({ ok: true, fileName: 'Arrow.op' });
  });
});

describe('an item kept from when the library was built', () => {
  // Written once, on 12 December 2026, and never rewritten: see tests/library/README.md.
  const kept = new Uint8Array(readFileSync(fileURLToPath(new URL('../../library/Reveal with a picture.op', import.meta.url))));

  it('is still read as an item: a lesson of one page with what was saved at its corner', () => {
    const read = readLibraryItem(kept);
    if (!read.ok) throw new Error(read.why);
    const { lesson, assets } = read.item;
    expect(lesson).toMatchObject({ formatVersion: 2, title: 'Reveal with a picture' });
    expect(lesson.pages).toHaveLength(1);
    expect(lesson.pages[0]).toMatchObject({ id: 'p1', size: [222, 131], background: null });
    expect(lesson.pages[0]!.objects).toMatchObject([
      { id: 'o1', type: 'shape', x: 0, y: 0, width: 120, height: 40, label: 'Reveal', onTap: { toggle: ['o2'] } },
      { id: 'o2', type: 'text', x: 148, y: 10, text: 'The joule', hidden: true, autoWidth: true },
      { id: 'o3', type: 'image', x: 8, y: 85, width: 40, height: 30, group: 'g1' },
      { id: 'o4', type: 'polygon', group: 'g1' },
    ]);
    // The button was locked when it was saved, and nothing in an item is.
    expect(lesson.pages[0]!.objects.some((object) => 'locked' in object)).toBe(false);
    const picture = lesson.pages[0]!.objects[2] as ImageObject;
    expect([...assets.keys()]).toEqual([picture.asset]);
  });

  it('still places what it held: the button with its answer, the group as a group, and the picture’s file', () => {
    const read = readLibraryItem(kept);
    if (!read.ok) throw new Error(read.why);
    const clip = clipOfItem(read.item);
    const doc = new LessonDocument(blankLesson());
    doc.takeAssets(clipAssets(clip));
    doc.execute(edit.placeObjects(doc.lesson.pages[0]!, clip, [100, 200], (kind) => doc.newId(kind), measureText)!);
    expect(validateLesson(doc.lesson)).toMatchObject({ ok: true });
    expect(doc.lesson.pages[0]!.objects).toMatchObject([
      { id: 'o1', type: 'shape', x: 100, y: 200, onTap: { toggle: ['o2'] } },
      { id: 'o2', type: 'text', x: 248, y: 210, hidden: true },
      { id: 'o3', type: 'image', x: 108, y: 285, group: 'g1' },
      { id: 'o4', type: 'polygon', group: 'g1' },
    ]);
    const picture = doc.lesson.pages[0]!.objects[2] as ImageObject;
    expect(doc.assets.get(picture.asset)).toEqual(read.item.assets.get(picture.asset));
  });
});
