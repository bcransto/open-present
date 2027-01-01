import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION, assetsOf, pictureTypeOf, readLessonFile, validateLesson, writeLessonFile } from '../../../src/format';
import type { LessonFile, TextObject } from '../../../src/format';
import { asSaved, markedOf } from '../../../src/model';
import { runsOf } from '../../../src/model/runs';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import { formattedLessonFile } from '../../helpers/formatted';
import { wordColorsLessonFile } from '../../helpers/word-colors';
import { wordLinksLessonFile } from '../../helpers/word-links';
import { groupsLessonFile } from '../../helpers/groups';
import { minimalPdf } from '../../helpers/minimal-pdf';
import { picturesLessonFile } from '../../helpers/pictures-lesson';
import { polygonsLessonFile } from '../../helpers/polygons';
import { sampleLessonFile } from '../../helpers/sample';
import { tapsLessonFile } from '../../helpers/taps';
import { turnedLessonFile } from '../../helpers/turned';

/**
 * Saved `.op` files for every format version, kept forever, so every version
 * this app has ever written is proven to still open. Next to each is the
 * lesson it must open as, in the current format.
 *
 *   tests/fixtures/v1/energy-transfer.op             the sample from the handoff brief
 *   tests/fixtures/v1/energy-transfer.expected.json
 *   tests/fixtures/v1/all-objects.op                 everything version 1 can hold
 *   tests/fixtures/v1/all-objects.expected.json
 *   tests/fixtures/v1/drawn-in-the-app.op            a lesson the app itself saved
 *   tests/fixtures/v1/drawn-in-the-app.expected.json
 *   tests/fixtures/v2/…                              the same three, saved by version 2,
 *                                                    which has the class layer
 *   tests/fixtures/v2/turned.op                      objects with a saved angle, an optional
 *                                                    field added to version 2
 *   tests/fixtures/v2/pictures.op                    pictures, a kind of object added to
 *                                                    version 2, with their files inside
 *   tests/fixtures/v2/groups.op                      objects in groups, an optional field
 *                                                    added to version 2
 *   tests/fixtures/v2/polygons.op                    polygons, a kind of object added to
 *                                                    version 2
 *   tests/fixtures/v2/taps.op                        objects that jump to a page or open a web
 *                                                    link when tapped, two optional fields
 *                                                    added to version 2
 *   tests/fixtures/v2/formatted.op                   text boxes with marks on their words, an
 *                                                    optional field added to version 2
 *   tests/fixtures/v2/word-links.op                  text boxes with web links on their words, a
 *                                                    mark added to version 2
 *   tests/fixtures/v2/word-colors.op                 text boxes with colors on their words, a
 *                                                    mark added to version 2
 *
 * A fixture is written once and never rewritten. After bumping FORMAT_VERSION,
 * add the new version's files with:
 *
 *   UPDATE_FIXTURES=1 npm test
 *
 * and update the expected JSON of the older fixtures by hand, to what the new
 * migration should turn them into. The render tests in tests/render/fixtures.spec.ts
 * open the same files in the app and compare each page with a saved picture.
 */
const fixturesDir = fileURLToPath(new URL('../../fixtures/', import.meta.url));

/** How to make each fixture for the current format version. */
const builders: Record<string, () => Promise<LessonFile>> = {
  'energy-transfer': sampleLessonFile,
  'all-objects': allObjectsLessonFile,
  turned: turnedLessonFile,
  pictures: picturesLessonFile,
  groups: groupsLessonFile,
  polygons: polygonsLessonFile,
  taps: tapsLessonFile,
  formatted: formattedLessonFile,
  'word-links': wordLinksLessonFile,
  'word-colors': wordColorsLessonFile,
};

/**
 * Fixtures for the current version that are not built here, because the app
 * wrote them: tests/render/saved-file.spec.ts draws a lesson with the app's
 * tools and saves it. Made, when missing, by running that test on a Mac with
 * UPDATE_FIXTURES=1.
 */
const savedByTheApp = ['drawn-in-the-app'];

interface Fixture {
  version: number;
  name: string;
  op: string;
  expected: string;
}

function fixturesOnDisk(): Fixture[] {
  const found: Fixture[] = [];
  for (let version = 1; version <= FORMAT_VERSION; version++) {
    const dir = `${fixturesDir}v${version}/`;
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('.op')) continue;
      const name = file.slice(0, -'.op'.length);
      found.push({ version, name, op: `${dir}${file}`, expected: `${dir}${name}.expected.json` });
    }
  }
  return found;
}

describe('fixture lessons', () => {
  it.runIf(process.env.UPDATE_FIXTURES === '1')('writes any fixture for the current version that is missing', async () => {
    const dir = `${fixturesDir}v${FORMAT_VERSION}/`;
    mkdirSync(dir, { recursive: true });
    for (const [name, build] of Object.entries(builders)) {
      if (existsSync(`${dir}${name}.op`)) continue;
      const file = await build();
      writeFileSync(`${dir}${name}.op`, writeLessonFile(file));
      writeFileSync(`${dir}${name}.expected.json`, `${JSON.stringify(file.lesson, null, 2)}\n`);
    }
  });

  it('has at least one saved lesson for every format version', () => {
    const versions = new Set(fixturesOnDisk().map((fixture) => fixture.version));
    for (let version = 1; version <= FORMAT_VERSION; version++) expect(versions, `version ${version}`).toContain(version);
  });

  it('has every fixture this version should have, and no others', () => {
    const current = fixturesOnDisk().filter((fixture) => fixture.version === FORMAT_VERSION);
    expect(current.map((fixture) => fixture.name).sort()).toEqual([...Object.keys(builders), ...savedByTheApp].sort());
  });

  it.each(fixturesOnDisk())('v$version $name still opens, as the lesson it was saved as', (fixture) => {
    const opened = readLessonFile(new Uint8Array(readFileSync(fixture.op)));
    const expected = JSON.parse(readFileSync(fixture.expected, 'utf8'));

    expect(opened.lesson).toEqual({ ...expected, formatVersion: FORMAT_VERSION });
    expect(opened.readOnly).toBe(false);
    expect(opened.warnings).toEqual([]);
    expect(opened.migratedFrom).toBe(fixture.version === FORMAT_VERSION ? null : fixture.version);
    expect(validateLesson(opened.lesson)).toMatchObject({ ok: true });

    // Every page background is in the file, under the hash of its own contents.
    for (const page of opened.lesson.pages) {
      if (!page.background) continue;
      const bytes = opened.assets.get(page.background.asset);
      expect(bytes, page.background.asset).toBeDefined();
      const hash = createHash('sha256').update(bytes!).digest('hex');
      expect(page.background.asset).toBe(`assets/${hash}.pdf`);
    }
  });

  it.each(fixturesOnDisk())('v$version $name holds the file of every picture in it, under the hash of its own contents', (fixture) => {
    const opened = readLessonFile(new Uint8Array(readFileSync(fixture.op)));
    for (const path of opened.lesson.pages.flatMap((page) => page.objects).flatMap(assetsOf)) {
      const bytes = opened.assets.get(path);
      expect(bytes, path).toBeDefined();
      const hash = createHash('sha256').update(bytes!).digest('hex');
      expect(path).toBe(`assets/${hash}.${pictureTypeOf(bytes!)}`);
    }
  });

  it('the fixture of pictures holds each of its three files once, though one is placed six times', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'pictures')!;
    const opened = readLessonFile(new Uint8Array(readFileSync(fixture.op)));
    const placed = opened.lesson.pages.flatMap((page) => page.objects).flatMap(assetsOf);
    expect(placed).toHaveLength(13);
    expect(new Set(placed).size).toBe(3);
    expect([...opened.assets.keys()].sort()).toEqual([...new Set(placed)].sort());
    const counts = [...new Set(placed)].map((path) => placed.filter((each) => each === path).length).sort();
    expect(counts).toEqual([2, 5, 6]);
  });

  it('the fixture of groups holds three groups, one with a locked member and one a copy of another, and a group of one', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'groups')!;
    const { objects } = readLessonFile(new Uint8Array(readFileSync(fixture.op))).lesson.pages[0]!;
    const members = (group: string): string[] => objects.filter((object) => object.group === group).map((object) => object.id);
    expect([members('g1'), members('g2'), members('g3'), members('g4')]).toEqual([['o2', 'o3', 'o4'], ['o5', 'o6', 'o7'], ['o8', 'o9', 'o10'], ['o11']]);
    expect(objects.filter((object) => object.locked).map((object) => object.id)).toEqual(['o7']);
    // The copy is the first group again, somewhere else: the same kinds of object, in the same layers.
    const kinds = (group: string): string[] => objects.filter((object) => object.group === group).map((object) => `${object.type} on ${object.layer}`);
    expect(kinds('g3')).toEqual(kinds('g1'));
    expect(objects.find((object) => object.id === 'o1')).not.toHaveProperty('group');
  });

  it('the fixture of taps holds every place a jump can go, two web links, a jump to a page that is gone, and an object with two actions', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'taps')!;
    const objects = readLessonFile(new Uint8Array(readFileSync(fixture.op))).lesson.pages.flatMap((page) => page.objects);
    const jumps = objects.flatMap((object) => (object.jump ? [[object.id, object.jump.to, 'page' in object.jump ? object.jump.page : null]] : []));
    expect(jumps).toEqual([
      ['o4', 'page', 'p2'],
      ['o5', 'next', null],
      ['o6', 'last', null],
      ['o9', 'first', null],
      ['o10', 'page', 'p9'],
      ['o11', 'last', null],
      ['o12', 'back', null],
      ['o13', 'previous', null],
      ['o14', 'first', null],
    ]);
    expect(objects.flatMap((object) => (object.link === undefined ? [] : [[object.id, object.link]]))).toEqual([
      ['o7', 'https://example.com/'],
      ['o8', 'http://example.org/a/page?of=it#here'],
    ]);
    expect(objects.find((object) => object.id === 'o11')).toMatchObject({ onTap: { toggle: ['o3'] }, jump: { to: 'last' } });
  });

  it('the fixture of formatted words holds every mark, alone and together, in each place a mark can be, each list as the app writes one', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'formatted')!;
    const boxes = readLessonFile(new Uint8Array(readFileSync(fixture.op))).lesson.pages[0]!.objects as TextObject[];
    const marked = (id: string): Array<[string, string]> => {
      const box = boxes.find((each) => each.id === id)!;
      return box.runs!.map(({ start, end, ...marks }) => [box.text.slice(start, end), JSON.stringify(marks)]);
    };
    // A bold box with a run, and a mark at the very start, in the middle and at the very end.
    expect(boxes[0]).toMatchObject({ bold: true });
    expect(marked('o1')).toEqual([['words', '{"italic":true}']]);
    expect(marked('o2')).toEqual([['Bold', '{"bold":true}'], ['italic', '{"italic":true}'], ['underlined', '{"underline":true}']]);
    expect([boxes[1]!.runs![0]!.start, boxes[1]!.runs!.at(-1)!.end]).toEqual([0, boxes[1]!.text.length]);
    expect(marked('o3')).toEqual([['2', '{"shift":"sub"}'], ['2', '{"shift":"super"}']]);
    expect(marked('o4')).toEqual([['All three', '{"bold":true,"italic":true,"underline":true}'], ['2', '{"bold":true,"shift":"super"}']]);
    // Across a line break, beside an emoji and over one, and with a mark this version does not know.
    expect(marked('o5')).toEqual([['rises\nand', '{"bold":true}']]);
    expect(marked('o6')).toEqual([['Fire ', '{"bold":true}'], ['🔥 burns', '{"underline":true}']]);
    expect(marked('o7')).toEqual([['later', '{"underline":true,"highlight":"#ffe066"}']]);
    // Reading a list tolerantly gives the list itself: there is nothing in any of them to put right.
    for (const box of boxes) expect(runsOf(box), box.id).toEqual(box.runs);
  });

  it('the fixture of links on words holds a link in each place one can be, beside each thing it can be beside, each list as the app writes one', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'word-links')!;
    const boxes = readLessonFile(new Uint8Array(readFileSync(fixture.op))).lesson.pages.flatMap((page) => page.objects) as TextObject[];
    const box = (id: string): TextObject => boxes.find((each) => each.id === id)!;
    const marked = (id: string): Array<[string, string]> => box(id).runs!.map(({ start, end, ...marks }) => [box(id).text.slice(start, end), JSON.stringify(marks)]);
    const [heat, light, sound] = ['https://example.com/heat', 'https://example.org/light', 'http://example.org/a/page?of=it#here'];
    // At the very start, in the middle and at the very end.
    expect(marked('o2')).toEqual([['Heat', `{"link":"${heat}"}`]]);
    expect(box('o2').runs![0]!.start).toBe(0);
    expect(marked('o3')).toEqual([['light', `{"link":"${light}"}`]]);
    expect(marked('o4')).toEqual([['sound', `{"link":"${sound}"}`]]);
    expect(box('o4').runs![0]!.end).toBe(box('o4').text.length);
    // Across a line break, and beside an emoji and over one.
    expect(marked('o5')).toEqual([['this line\nto the next', `{"link":"${heat}"}`]]);
    expect(marked('o6')).toEqual([['Fire ', `{"link":"${heat}"}`], ['🔥 burns', `{"link":"${light}"}`]]);
    // With bold on part of one link, with an underline, and below the line: the link written after the other marks.
    expect(marked('o7')).toEqual([['Bold', `{"bold":true,"link":"${heat}"}`], [' heat', `{"link":"${heat}"}`], ['underlined light', `{"underline":true,"link":"${light}"}`]]);
    expect(marked('o11')).toEqual([['2', `{"shift":"sub","link":"${heat}"}`], ['bold', `{"link":"${light}"}`]]);
    expect(box('o11').bold).toBe(true);
    // Two links that touch and open different pages are two entries.
    expect(marked('o8')).toEqual([['heat', `{"link":"${heat}"}`], ['light', `{"link":"${light}"}`]]);
    expect(box('o8').runs![0]!.end).toBe(box('o8').runs![1]!.start);
    // In a box with a link of its own, in one that jumps, and in one that is turned.
    expect([box('o9').link, marked('o9')]).toEqual([heat, [['this word', `{"link":"${light}"}`]]]);
    expect([box('o10').jump, marked('o10')]).toEqual([{ to: 'next' }, [['this word', `{"link":"${sound}"}`]]]);
    expect([box('o12').rotation, box('o12').jump, marked('o12')]).toEqual([30, { to: 'back' }, [['words\nstill', `{"link":"${heat}"}`]]]);
    // Reading a list tolerantly gives the list itself: there is nothing in any of them to put right.
    for (const each of boxes) expect(runsOf(each), each.id).toEqual(each.runs ?? []);
  });

  it('the fixture of colors on words holds a color in each place one can be, beside each thing it can be beside, each box as the app saves one', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'word-colors')!;
    const boxes = readLessonFile(new Uint8Array(readFileSync(fixture.op))).lesson.pages.flatMap((page) => page.objects) as TextObject[];
    const box = (id: string): TextObject => boxes.find((each) => each.id === id)!;
    const marked = (id: string): Array<[string, string]> => box(id).runs!.map(({ start, end, ...marks }) => [box(id).text.slice(start, end), JSON.stringify(marks)]);
    const [ink, red, green, blue, purple, heat] = ['#1c2530', '#c0392b', '#1e7b34', '#0b6e8f', '#6b3fa0', 'https://example.com/heat'];
    // At the very start, in the middle and at the very end, and two that touch.
    expect(marked('o2')).toEqual([['Red', `{"color":"${red}"}`]]);
    expect(box('o2').runs![0]!.start).toBe(0);
    expect(marked('o3')).toEqual([['green', `{"color":"${green}"}`], ['red', `{"color":"${red}"}`], ['blue', `{"color":"${blue}"}`]]);
    expect(box('o3').runs![1]!.end).toBe(box('o3').runs![2]!.start);
    expect(marked('o4')).toEqual([['purple', `{"color":"${purple}"}`]]);
    expect(box('o4').runs![0]!.end).toBe(box('o4').text.length);
    // Across a line break, and beside an emoji and over one.
    expect(marked('o5')).toEqual([['this line\nto the next', `{"color":"${red}"}`]]);
    expect(marked('o6')).toEqual([['Fire ', `{"color":"${red}"}`], ['🔥 burns', `{"color":"${green}"}`]]);
    // With bold, with an underline, and below the line: the color written after the other marks, and after a link.
    expect(marked('o7')).toEqual([['Bold red', `{"bold":true,"color":"${red}"}`], ['underlined green', `{"underline":true,"color":"${green}"}`], ['2', `{"shift":"sub","color":"${blue}"}`]]);
    expect(marked('o8')).toEqual([['red link', `{"link":"${heat}","color":"${red}"}`], ['link as links are', `{"link":"${heat}"}`]]);
    // A box whose whole color was changed has the color and no word has one. A box with every word colored has it too,
    // but for its linked word, which holds the color of its box as its own.
    expect([box('o9').color, marked('o9')]).toEqual([green, [['link', `{"link":"${heat}"}`]]]);
    expect([box('o10').color, marked('o10')]).toEqual([blue, [['red word', `{"color":"${red}"}`], ['blue link', `{"link":"${heat}","color":"${blue}"}`]]]);
    expect([box('o11').color, box('o11').bold, marked('o11')]).toEqual([purple, true, [['ink word', `{"color":"${ink}"}`]]]);
    expect([box('o12').rotation, box('o12').autoWidth, marked('o12')]).toEqual([30, true, [['words\nstill', `{"color":"${red}"}`]]]);
    for (const each of boxes) {
      // Reading a list tolerantly gives the list itself: there is nothing in any of them to put right.
      expect(runsOf(each), each.id).toEqual(each.runs ?? []);
      // And the box says its color, its bold and its marks as the app would on saving it: a box left as it was opened is left as it was written.
      const { bold, italic, color, runs } = each;
      expect(asSaved(markedOf(each), each.text.length, each.color), each.id).toEqual({ bold, italic, color, runs });
    }
  });

  it('the brief’s sample still holds the PDF it was saved with, byte for byte', () => {
    const fixture = fixturesOnDisk().find((candidate) => candidate.name === 'energy-transfer' && candidate.version === 1)!;
    const opened = readLessonFile(new Uint8Array(readFileSync(fixture.op)));
    expect(opened.assets.get(opened.lesson.pages[0]!.background!.asset)).toEqual(minimalPdf());
  });

  it('a fixture saved again by this version is the same file, when it was written by this version', () => {
    for (const fixture of fixturesOnDisk().filter((candidate) => candidate.version === FORMAT_VERSION)) {
      const bytes = new Uint8Array(readFileSync(fixture.op));
      expect(writeLessonFile(readLessonFile(bytes)), fixture.name).toEqual(bytes);
    }
  });
});
