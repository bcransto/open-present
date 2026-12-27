import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import type { TestInfo } from '@playwright/test';
import { readLessonFile, writeLessonFile } from '../../src/format';
import type { ImageObject, InkObject, Lesson, LessonObject, PolygonObject, ShapeObject, TextObject } from '../../src/format';
import { PAGE_AREA_IN_THE_APP } from '../../src/headless/api';
import { STEP_NAMES } from '../../src/headless/steps';
import { toHundredths } from '../../src/model';
import { boundsAround } from '../../src/model/geometry';
import type { LessonDescription, Step, StepResult } from '../../src/headless/steps';
import { buildPdf } from '../helpers/minimal-pdf';
import { quartersPng } from '../helpers/picture-files';
import { revealerLesson } from '../helpers/revealer';
import { fakeDisk, readDiskFile, readFolderFile, setDisk } from './helpers/disk';
import {
  addPictureFile,
  addText,
  clickPage,
  counter,
  dragOnPage,
  dragRow,
  expectSharpBackground,
  importPdf,
  layerGroup,
  layerRow,
  openLessonFile,
  picturesDrawn,
  pointOnScreen,
  prep,
  rowsIn,
  selectRows,
  setField,
  shapeKindButton,
  sheet,
  stroke,
  swatch,
  teach,
  whenTapped,
  wordsOf,
} from './helpers/page';
import { MODES, PICTURE, expectSamePicture, fixtures, pictureName } from './helpers/pictures';
import { SIDES, drawnBoxes, drawnWithin } from './helpers/seen';
import { op, root } from './helpers/tool';

/**
 * The command line tool, `cli/op.ts`, against the app.
 *
 * The tool has no editor or page drawer of its own. It runs the app's, on a
 * bare page in a hidden copy of Chrome. These tests hold it to that: what it
 * draws must be the picture the app is checked against, and a lesson it
 * builds must be, to the byte, the file the app saves for the same steps.
 */

/** A PNG picture's width in pixels, read from its header. */
const pngWidth = (png: Buffer): number => png.readUInt32BE(16);

const { threshold, maxDiffPixels } = PICTURE;

test.describe('the tool draws a page as the app does', () => {
  /** The app's own picture of a fixture page: the one fixtures.spec.ts checks the app against. */
  const appsPicture = (name: string): Buffer =>
    readFileSync(`${root}tests/render/fixtures.spec.ts-snapshots/${name}-chromium-${process.platform}.png`);

  for (const fixture of fixtures) {
    const pages = readLessonFile(new Uint8Array(readFileSync(fixture.path))).lesson.pages;
    for (const [index, lessonPage] of pages.entries()) {
      // Only portrait pages. The app puts those at the top of the window, on
      // whole pixels. It centres a landscape page, which can leave it between
      // pixels, and where depends on how big its page area was: the tool has
      // to be told that, with --area, as the tests of a landscape page below
      // tell it. These are told only how wide the saved picture is.
      if (lessonPage.size[0] >= lessonPage.size[1]) continue;
      for (const mode of MODES) {
        test(`${fixture.version} ${fixture.name} page ${index + 1} in ${mode}`, async ({}, testInfo) => {
          const name = pictureName(fixture, index + 1, mode);
          const fromTheApp = appsPicture(name);
          // Drawn as wide as the app drew it, at two screen pixels to the CSS pixel.
          const width = pngWidth(fromTheApp) / 2;
          const out = testInfo.outputPath(`${name}.png`);

          await op('draw', fixture.path, '--page', String(index + 1), '--mode', mode, '--width', String(width), '--out', out);

          expectSamePicture(testInfo, readFileSync(out), fromTheApp, name);
        });
      }
    }
  }

  test('the tool has its page area where the app has its own, while preparing and while teaching', async ({ page }) => {
    // A slanted edge is smoothed by where it falls on the screen, so the tool's sheet has to be on the pixels the app's is on.
    await fakeDisk(page);
    await page.goto('./');
    const pageArea = async (): Promise<{ left: number; top: number }> => {
      const box = (await page.locator('.op-viewport').boundingBox())!;
      return { left: box.x, top: box.y };
    };
    expect(await pageArea()).toEqual(PAGE_AREA_IN_THE_APP.prep);
    await teach(page);
    expect(await pageArea()).toEqual(PAGE_AREA_IN_THE_APP.teach);
  });

  test('a page of turned objects with one turned five degrees further, or one degree, is not taken for the same picture', async ({}, testInfo) => {
    const fixture = fixtures.find((each) => each.name === 'turned')!;
    const name = pictureName(fixture, 1, 'prep');
    const fromTheApp = appsPicture(name);
    const file = readLessonFile(new Uint8Array(readFileSync(fixture.path)));
    // The smallest turned shape on the page.
    Object.assign(file.lesson.pages[0]!.objects.find((object) => object.id === 'o6')!, { rotation: 17 });
    const damaged = testInfo.outputPath('damaged.op');
    writeFileSync(damaged, writeLessonFile(file));
    const out = testInfo.outputPath('damaged.png');

    await op('draw', damaged, '--page', '1', '--mode', 'prep', '--width', String(pngWidth(fromTheApp) / 2), '--out', out);
    // And one turned a single degree further, which moves its far corner about two points.
    Object.assign(file.lesson.pages[0]!.objects.find((object) => object.id === 'o6')!, { rotation: 13 });
    const slightly = testInfo.outputPath('slightly.op');
    writeFileSync(slightly, writeLessonFile(file));
    const oneDegree = testInfo.outputPath('slightly.png');
    await op('draw', slightly, '--page', '1', '--mode', 'prep', '--width', String(pngWidth(fromTheApp) / 2), '--out', oneDegree);

    const path = testInfo.snapshotPath('damaged.png');
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, fromTheApp);
    expect(readFileSync(out)).not.toMatchSnapshot('damaged.png', { threshold, maxDiffPixels });
    expect(readFileSync(oneDegree)).not.toMatchSnapshot('damaged.png', { threshold, maxDiffPixels });
  });
});

/**
 * While a lesson is prepared an object can be off its page, where the app
 * shows it on the grey. A picture the tool draws is of the sheet alone, so it
 * was cut at the page's edge before there was anything beyond it to cut, and
 * still is: the MCP server draws its pictures by the same engine.
 */
test('a picture is of the page alone, in Prep as in Teach: what hangs over the edge is cut there, and what is off the page is not in it', async ({}, testInfo) => {
  const box = (id: string, x: number): ShapeObject => ({ id, type: 'shape', layer: 'middle', z: Number(id.slice(1)), shape: 'rect', x, y: 300, width: 120, height: 50, fill: '#c0392b', stroke: null, strokeWidth: 0 });
  const saved = (name: string, objects: LessonObject[]): string => {
    const path = testInfo.outputPath(`${name}.op`);
    writeFileSync(path, writeLessonFile({ lesson: { format: 'openpresent', formatVersion: 2, title: name, pages: [{ id: 'p1', size: [612, 792], background: null, objects }] }, assets: new Map() }));
    return path;
  };
  // One box half off the left edge, and then with it one off the page to each side, as far as an object may be.
  const hanging = saved('hanging', [box('o1', -60)]);
  const withMoreOff = saved('with-more-off', [box('o1', -60), box('o2', -732), box('o3', 1224)]);
  const blank = saved('blank', []);

  for (const mode of MODES) {
    const drawn = async (lesson: string): Promise<Buffer> => {
      const out = testInfo.outputPath(`${mode}.png`);
      await op('draw', lesson, '--page', '1', '--mode', mode, '--width', '612', '--out', out);
      return readFileSync(out);
    };
    const picture = await drawn(hanging);
    // The page and no more of it: 612 by 792 points, at two pixels to the point.
    expect([pngWidth(picture), picture.readUInt32BE(20)], mode).toEqual([1224, 1584]);
    // The half of the box that is on the page is in it.
    expect(picture.equals(await drawn(blank)), mode).toBe(false);
    // And what is off the page makes no difference to a single pixel.
    expect(picture.equals(await drawn(withMoreOff)), mode).toBe(true);
  }
});

/**
 * The fixture pictures above are of the app in one size of window. These are
 * of the app in windows of other widths, which leave the sheet a width that
 * is no round number of pixels to the point, as a scrollbar on Linux does.
 * At such a size every slanted edge is smoothed by where it falls on the
 * screen's pixels, so this is where the tool's picture and the app's part
 * company if the tool has its sheet anywhere but where the app has it.
 */
for (const windowWidth of [1085, 1093, 997]) {
  test.describe(`the tool draws slanted edges as the app does, in a window ${windowWidth} wide`, () => {
    test.use({ viewport: { width: windowWidth, height: 1400 }, deviceScaleFactor: 2 });

    for (const name of ['polygons', 'turned']) {
      for (const mode of MODES) {
        test(`the fixture of ${name} in ${mode}`, async ({ page }, testInfo) => {
          const fixture = fixtures.find((each) => each.version === 'v2' && each.name === name)!;
          await fakeDisk(page);
          await page.goto('./');
          await openLessonFile(page, fixture.name, new Uint8Array(readFileSync(fixture.path)));
          if (mode === 'teach') await teach(page);
          await page.evaluate(() => document.fonts.ready);
          await page.mouse.move(2, 2);
          const fromTheApp = await sheet(page).screenshot({ scale: 'device' });

          const out = testInfo.outputPath(`${name}.png`);
          await op('draw', fixture.path, '--page', '1', '--mode', mode, '--width', String(pngWidth(fromTheApp) / 2), '--out', out);
          expectSamePicture(testInfo, readFileSync(out), fromTheApp, `${name}-${mode}-${windowWidth}`);
        });
      }
    }
  });
}

/**
 * A landscape page fits whole, and the app puts it in the middle of its page
 * area. Where that leaves the sheet, to a fraction of a pixel, depends on how
 * big the page area is, which `--width` does not say. Told the page area's
 * size with `--area`, the tool has the sheet where the app has it: in windows
 * of several sizes, since any one could agree by chance, and on a page whose
 * every edge is slanted.
 */
const SLANTED: Lesson = {
  format: 'openpresent',
  formatVersion: 2,
  title: 'Slanted',
  pages: [
    {
      id: 'p1',
      size: [960, 540],
      background: null,
      objects: [
        { id: 'o1', type: 'polygon', layer: 'middle', z: 0, fill: '#e9e2f5', stroke: '#6b3fa0', strokeWidth: 1.5, points: [[120, 80], [420, 130], [360, 400], [90, 330]], rotation: 7 },
        { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 520, y: 120, width: 260, height: 150, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2, rotation: 23 },
        { id: 'o3', type: 'shape', shape: 'line', layer: 'middle', z: 2, x: 480, y: 480, width: 400, height: -90, fill: null, stroke: '#1c2530', strokeWidth: 1 },
        { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 560, y: 380, width: 200, autoWidth: true, text: 'Turned words', fontSize: 24, bold: false, italic: false, align: 'left', color: '#0b6e8f', rotation: 341 },
      ],
    },
  ],
};

for (const [width, height] of [[1100, 1400], [1099, 1400], [1100, 1401], [1280, 720], [1437, 811]] as const) {
  test.describe(`the tool has a landscape page where the app has it, in a window ${width} by ${height}`, () => {
    test.use({ viewport: { width, height }, deviceScaleFactor: 2 });

    for (const mode of MODES) {
      test(`in ${mode}`, async ({ page }, testInfo) => {
        const lessonFile = testInfo.outputPath('slanted.op');
        const bytes = writeLessonFile({ lesson: SLANTED, assets: new Map() });
        writeFileSync(lessonFile, bytes);
        await fakeDisk(page);
        await page.goto('./');
        await openLessonFile(page, 'Slanted', bytes);
        if (mode === 'teach') await teach(page);
        await page.evaluate(() => document.fonts.ready);
        await page.mouse.move(2, 2);
        const area = (await page.locator('.op-viewport').boundingBox())!;
        const fromTheApp = await sheet(page).screenshot({ scale: 'device' });

        const out = testInfo.outputPath('slanted.png');
        await op('draw', lessonFile, '--mode', mode, '--area', `${area.width}x${area.height}`, '--out', out);
        expectSamePicture(testInfo, readFileSync(out), fromTheApp, `slanted-${mode}-${width}x${height}`);
      });
    }
  });
}

test('the tool bundles nothing as it starts, so it shares no folder of bundled code with any other copy of itself', async () => {
  // Vite keeps what it bundles of the libraries the app uses in one folder for the whole project, and throws that
  // folder away when it was made under another setting, or when the Svelte plugin reads its own record of it while
  // another copy is writing it. Several tools starting at once each threw away what the others' pages were loading
  // from, and a page then never started. So the tool is to bundle nothing, which Vite's own log of it shows.
  const fixture = fixtures.find((each) => each.name === 'all-objects')!;
  const { stderr } = await promisify(execFile)(process.execPath, ['cli/op.ts', 'describe', fixture.path], { cwd: root, env: { ...process.env, DEBUG: 'vite:deps' }, maxBuffer: 64 * 1024 * 1024 });
  expect(stderr).not.toContain('vite:deps');
});

test('the tool refuses a page area that is no size, and a width given along with one', async ({}, testInfo) => {
  const out = testInfo.outputPath('never.png');
  const refused = (...how: string[]): Promise<string | null> =>
    op('draw', fixtures[0]!.path, '--out', out, ...how).then(
      () => null,
      (error: { stderr: string }) => error.stderr,
    );
  for (const area of ['552', '552x', 'x1356', '0x1356', '552x0', '552 x 1356', '-552x1356', '5e2x1356']) {
    expect(await refused(`--area=${area}`), area).toContain('--area must be the width and height of the page area in CSS pixels, both above 0, such as 552x1356.');
  }
  expect(await refused('--area', '552x1356', '--width', '520')).toContain('Give --width or --area, not both.');
  expect(existsSync(out)).toBe(false);
});

test('a turned shape a hair under a whole size is drawn in the box the tool works out, by more than a sixty-fourth', async ({ page }, testInfo) => {
  // As a drag of the mouse leaves one: 129.99996 by 79.99999, which Chrome lays out a whole sixty-fourth
  // less each way. Turned, the rectangle around it is out by both at once. See `drawnWithin`.
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'A hair under',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'shape', shape: 'ellipse', layer: 'middle', z: 0, x: 290.00001, y: 180.00001, width: 129.99996, height: 79.99999, fill: '#dff2e1', stroke: null, strokeWidth: 1.5, rotation: 30 },
        ],
      },
    ],
  };
  const lessonFile = testInfo.outputPath('a-hair-under.op');
  const bytes = writeLessonFile({ lesson, assets: new Map() });
  writeFileSync(lessonFile, bytes);
  await fakeDisk(page);
  await page.goto('./');
  await openLessonFile(page, 'A hair under', bytes);
  const drawn = (await drawnBoxes(page)).o1!;
  const [described] = (JSON.parse(await op('describe', lessonFile)) as LessonDescription).pages[0]!.objects;

  expect(described!.turned).toBe(30);
  for (const side of SIDES) expect(Math.abs(described!.box![side] - drawn[side]), side).toBeLessThan(drawnWithin(side, 30));
  // It is the case the allowance for a turned object is there for: further out than an upright one may be.
  expect(Math.abs(described!.box!.width - drawn.width)).toBeGreaterThan(drawnWithin('width', 0));
});

test.describe('the tool says what is in a lesson', () => {
  test('checks a lesson, and says plainly when a file is not one', async ({}, testInfo) => {
    expect(await op('check', fixtures[0]!.path)).toContain('This is a lesson this version can open.');

    const notALesson = testInfo.outputPath('notes.op');
    writeFileSync(notALesson, 'These are my notes.');
    const failure = await op('check', notALesson).then(
      () => null,
      (error: { stderr: string; code: number }) => error,
    );
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain('This file is not an OpenPresent lesson');
  });

  test('refuses a picture file that is not a picture, or is not there, and says which', async ({}, testInfo) => {
    const failure = (run: Promise<string>): Promise<{ stderr: string; code: number } | null> =>
      run.then(
        () => null,
        (error: { stderr: string; code: number }) => error,
      );
    const stepsFile = testInfo.outputPath('steps.json');
    const lessonFile = testInfo.outputPath('built.op');
    const steps: Step[] = [{ do: 'addPicture', file: 'notes.png' }];
    writeFileSync(stepsFile, JSON.stringify(steps));

    const missing = await failure(op('run', stepsFile, '--out', lessonFile));
    expect(missing?.code).toBe(1);
    expect(missing?.stderr).toContain(`There is no picture at ${testInfo.outputPath('notes.png')}.`);

    writeFileSync(testInfo.outputPath('notes.png'), 'These are my notes.');
    const refused = await failure(op('run', stepsFile, '--out', lessonFile));
    expect(refused?.code).toBe(1);
    expect(refused?.stderr).toContain('notes.png: This file is not a picture OpenPresent can use.');
  });

  test('describes every page and object, with the box each object covers', async () => {
    const fixture = fixtures.find((each) => each.name === 'all-objects')!;
    const described = JSON.parse(await op('describe', fixture.path)) as LessonDescription;

    expect(described.title).toBe('All Objects');
    expect(described.pages.map((page) => [page.number, page.id, page.size, page.hasBackground, page.classInkStrokes])).toEqual([
      [1, 'p1', [612, 792], true, 2],
      [2, 'p2', [792, 612], false, 0],
    ]);
    const first = Object.fromEntries(described.pages[0]!.objects.map((object) => [object.id, object]));
    expect(first.o5).toMatchObject({ type: 'shape', name: 'Reveal', showsOrHides: ['o6'], box: { left: 100, top: 320, width: 110, height: 34 } });
    expect(first.o6).toMatchObject({ type: 'text', startsHidden: true });
    expect(first.o8!.box).toEqual({ left: 100, top: 410, width: 190, height: 110 });
    // A text box's size is not in the file. It is measured, in the app's own way.
    expect(first.o3!.box!.height).toBeGreaterThan(17.5 * 2.5);
  });
});

test('the tool refuses a step a value the app\'s controls would never give, says the limit, and saves nothing', async ({}, testInfo) => {
  const lessonFile = testInfo.outputPath('built.op');
  const refused = async (...steps: Step[]): Promise<string> => {
    const stepsFile = testInfo.outputPath('steps.json');
    writeFileSync(stepsFile, JSON.stringify(steps));
    const failure = await op('run', stepsFile, '--out', lessonFile).then(
      () => null,
      (error: { stderr: string; code: number }) => error,
    );
    expect(failure?.code).toBe(1);
    expect(existsSync(lessonFile)).toBe(false);
    return failure!.stderr;
  };
  const box = { x: 60, y: 60, width: 120, height: 40 };
  expect(await refused({ do: 'addText', at: [60, 50], words: 'Joules', style: { fontSize: 500 } })).toContain(
    'Step 1 (addText) could not be done. fontSize must be a whole number from 4 to 400, which are the sizes the app makes text.',
  );
  expect(await refused({ do: 'addShape', box, style: { strokeWidth: 99 } })).toContain(
    'Step 1 (addShape) could not be done. strokeWidth must be from 0 to 40 in halves of a point, which are the widths the app makes an outline.',
  );
  expect(await refused({ do: 'addShape', box }, { do: 'restyleShapes', ids: ['o1'], style: { fill: '#C0392B' } })).toContain(
    'Step 2 (restyleShapes) could not be done. fill must be a color as the app gives one: # and six hex digits in small letters, such as #c0392b, or null for none.',
  );
  // A locked object is moved only by a step that says locks are ignored, and by no other word.
  const locked: Step[] = [{ do: 'addShape', box }, { do: 'setLocked', ids: ['o1'], locked: true }];
  expect(await refused(...locked, { do: 'moveObjects', ids: ['o1'], by: [10, 0] })).toContain('Step 3 (moveObjects) could not be done. "o1" is locked, so it cannot be moved.');
  expect(await refused(...locked, { do: 'moveObjects', ids: ['o1'], by: [10, 0], locks: 'off' as 'ignored' })).toContain('Step 3 (moveObjects) could not be done. locks must be one of: kept, ignored.');
});

test.describe('the tool titles a lesson by the name of its file, as the app\'s Save does', () => {
  const titleOf = (path: string): string => readLessonFile(new Uint8Array(readFileSync(path))).lesson.title;
  const steps = (testInfo: TestInfo, list: Step[]): string => {
    const stepsFile = testInfo.outputPath('steps.json');
    writeFileSync(stepsFile, JSON.stringify(list));
    return stepsFile;
  };

  test('a new lesson, one started from a lesson, and one started from a PDF', async ({}, testInfo) => {
    const stepsFile = steps(testInfo, [{ do: 'addText', at: [60, 50], words: 'Joules' }]);

    const first = testInfo.outputPath('Energy Transfer.op');
    const report = JSON.parse(await op('run', stepsFile, '--out', first)) as { lesson: LessonDescription };
    expect(titleOf(first)).toBe('Energy Transfer');
    // What the run prints is the lesson as it was saved.
    expect(report.lesson.title).toBe('Energy Transfer');

    // Saved under another name, a lesson takes that name, as with Save As. Nothing else about it changes.
    const second = testInfo.outputPath('Forces.op');
    await op('run', steps(testInfo, []), '--lesson', first, '--out', second);
    expect(titleOf(second)).toBe('Forces');
    const lessonIn = (path: string): Lesson => readLessonFile(new Uint8Array(readFileSync(path))).lesson;
    expect({ ...lessonIn(second), title: 'Energy Transfer' }).toEqual(lessonIn(first));

    // Saved under the name it has, it is the file it was, to the byte.
    mkdirSync(testInfo.outputPath('again'));
    const again = testInfo.outputPath('again', 'Energy Transfer.op');
    await op('run', steps(testInfo, []), '--lesson', first, '--out', again);
    expect(readFileSync(again).equals(readFileSync(first)), 'opened and saved under its own name, the file is the same bytes').toBe(true);

    // New from PDF names a lesson after the PDF, until it is saved: then it has its file's name.
    const pdfFile = testInfo.outputPath('Worksheet.pdf');
    writeFileSync(pdfFile, buildPdf([{ width: 612, height: 792, gray: 0.95, text: 'Worksheet' }]));
    const third = testInfo.outputPath('Motion.op');
    await op('run', steps(testInfo, []), '--pdf', pdfFile, '--out', third);
    expect(titleOf(third)).toBe('Motion');
  });

  test('by all of the name before its .op, with the spaces at its ends left off, and Untitled Lesson where that leaves nothing', async ({}, testInfo) => {
    const titled = async (name: string): Promise<string> => {
      await op('run', steps(testInfo, []), '--out', testInfo.outputPath(name));
      return titleOf(testInfo.outputPath(name));
    };
    expect(await titled('Chapter 1.2.op')).toBe('Chapter 1.2');
    expect(await titled('  Spaced out  .op')).toBe('Spaced out');
    expect(await titled('.op')).toBe('Untitled Lesson');
    expect(await titled('  .op')).toBe('Untitled Lesson');
    // The ending is a lesson's in capitals too, as it is to the library and to the Mac.
    expect(await titled('Loud.OP')).toBe('Loud');
  });

  test('and saves under no name that does not end in .op, before a step is run', async ({}, testInfo) => {
    // The step would fail if it were run: the refusal comes first.
    const stepsFile = steps(testInfo, [{ do: 'deleteObjects', ids: ['o9'] }]);
    for (const name of ['notes.txt', 'Chapter 1.2', 'Energy', 'Energy.op.txt', 'op']) {
      const out = testInfo.outputPath(name);
      const failure = await op('run', stepsFile, '--out', out).then(
        () => null,
        (error: { stderr: string; code: number }) => error,
      );
      expect(failure?.code, name).toBe(1);
      expect(failure?.stderr, name).toContain(`A lesson is saved in a file whose name ends in .op. ${out} does not.`);
      expect(existsSync(out), name).toBe(false);
    }
  });

  test('and has no other way to give one a title, as the app has none', async ({}, testInfo) => {
    const out = testInfo.outputPath('Named.op');
    const failure = await op('run', steps(testInfo, []), '--out', out, '--title', 'Something else').then(
      () => null,
      (error: { stderr: string; code: number }) => error,
    );
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain("Unknown option '--title'");
    expect(existsSync(out)).toBe(false);
  });
});

/**
 * The exit test for phase 1.5.
 *
 * A small lesson is built twice: once in the app, with the mouse and the
 * keyboard, and once by the tool, from a list of steps. It has a question, a
 * button, and an answer that starts hidden and that the button shows. Two
 * objects are lined up, and one change is made and undone.
 *
 * The two must be the same lesson in every way that can be checked: the same
 * file to the byte, every object in the same box, and the same picture of the
 * page, while preparing and while teaching.
 */
test.describe('a lesson built by the tool is the lesson the app builds', () => {
  // Tall enough that the whole page is in view, so the app's picture is of all of it.
  test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

  test('the same file, the same boxes and the same pictures', async ({ page }, testInfo) => {
    // ---- In the app, by hand ----
    await fakeDisk(page);
    await page.goto('./');
    const action = page.getByRole('region', { name: 'Action' });
    // Saved under a name of its own, which is then the lesson's title. The tool saves under the same name
    // below, and the two files are the same bytes only if it titles its lesson the same way.
    await setDisk(page, { saveAs: 'The joule.op' });
    const save = async (): Promise<Uint8Array> => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Meta+s');
      await expect(page.locator('header .state')).toHaveCount(0);
      return (await readDiskFile(page, 'The joule.op'))!;
    };

    await addText(page, 60, 50, 'What is energy measured in?');
    await page.keyboard.press('u');
    await stroke(page, [60, 120], [180, 160]);
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');
    await addText(page, 220, 128, 'The joule');
    await action.getByLabel('Hidden when the lesson starts').check();
    await selectRows(page, 'Reveal');
    await whenTapped(page, 'Show or hide objects');
    await action.getByRole('list').getByLabel('The joule').check();
    // Saved here, before anything is lined up, to learn where the mouse put things.
    const placed = readLessonFile(await save()).lesson.pages[0]!.objects;

    await selectRows(page, 'Reveal', 'The joule');
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Align vertical centers' }).click();
    // One change made and taken back.
    await selectRows(page, 'Reveal');
    await page.getByLabel('Label').fill('Tap me');
    await page.getByLabel('Label').press('Enter');
    await page.keyboard.press('Meta+z');
    const fromTheApp = await save();

    const boxesInTheApp = await drawnBoxes(page);
    await page.mouse.move(2, 2);
    /** A picture of the sheet as the app shows it now, and how wide the sheet is. */
    const pictureOfTheApp = async (): Promise<{ width: number; png: Buffer }> => {
      const box = (await sheet(page).boundingBox())!;
      expect(box.y + box.height, 'the whole page is in view').toBeLessThanOrEqual(1400);
      return { width: box.width, png: await sheet(page).screenshot({ scale: 'device' }) };
    };
    const appInPrep = await pictureOfTheApp();
    await teach(page);
    const appInTeach = await pictureOfTheApp();

    // ---- By the tool, from steps ----
    const [question, button, answer] = placed as [TextObject, ShapeObject, TextObject];
    const steps: Step[] = [
      { do: 'addText', at: [question.x, question.y], words: 'What is energy measured in?' },
      { do: 'addShape', box: { x: button.x, y: button.y, width: button.width, height: button.height } },
      { do: 'labelShapes', ids: ['o2'], label: 'Reveal' },
      { do: 'addText', at: [answer.x, answer.y], words: 'The joule' },
      { do: 'setStartsHidden', id: 'o3', hidden: true },
      { do: 'setTapTarget', button: 'o2', target: 'o3' },
      { do: 'alignObjects', ids: ['o2', 'o3'], how: 'middle' },
      { do: 'labelShapes', ids: ['o2'], label: 'Tap me' },
      { do: 'undo' },
    ];
    const stepsFile = testInfo.outputPath('steps.json');
    const lessonFile = testInfo.outputPath('The joule.op');
    writeFileSync(stepsFile, JSON.stringify(steps));
    const report = JSON.parse(await op('run', stepsFile, '--out', lessonFile)) as { steps: StepResult[]; lesson: LessonDescription };

    // Each step did what the app's Undo button would have called it.
    expect(report.steps.map((step) => step.did)).toEqual([
      'Add Text', 'Add Shape', 'Change Label', 'Add Text', 'Hide at Start', 'Change Action', 'Align', 'Change Label', 'Undo Change Label',
    ]);
    expect(report.steps.map((step) => step.id)).toEqual(['o1', 'o2', undefined, 'o3', undefined, undefined, undefined, undefined, undefined]);

    // The same file, to the byte.
    const fromTheTool = new Uint8Array(readFileSync(lessonFile));
    expect(readLessonFile(fromTheTool).lesson).toEqual(readLessonFile(fromTheApp).lesson);
    expect(Buffer.from(fromTheTool).equals(Buffer.from(fromTheApp)), 'the two files are the same bytes').toBe(true);

    // Every object in the box the app draws it in. The tool works its boxes out; the app's are read off the screen.
    for (const object of report.lesson.pages[0]!.objects) {
      const drawn = boxesInTheApp[object.id]!;
      for (const side of SIDES) {
        expect(Math.abs(object.box![side] - drawn[side]), `${object.id} ${side}`).toBeLessThan(drawnWithin(side, object.turned));
      }
    }

    // The same pictures, while preparing and while teaching.
    for (const [mode, fromTheApp] of [['prep', appInPrep], ['teach', appInTeach]] as const) {
      const out = testInfo.outputPath(`tool-${mode}.png`);
      await op('draw', lessonFile, '--mode', mode, '--width', String(fromTheApp.width), '--out', out);
      expectSamePicture(testInfo, readFileSync(out), fromTheApp.png, `built-lesson-${mode}`);
    }
  });

  test('a stroke rubbed through by one press of the eraser is the same two strokes', async ({ page }, testInfo) => {
    // ---- In the app, by hand ----
    await fakeDisk(page);
    await page.goto('./');
    await setDisk(page, { saveAs: 'Rubbed.op' });
    const save = async (): Promise<Uint8Array> => {
      await page.keyboard.press('Meta+s');
      await expect(page.locator('header .state')).toHaveCount(0);
      return (await readDiskFile(page, 'Rubbed.op'))!;
    };
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [200, 230], [320, 210]);
    // Saved here, before it is rubbed, to learn where the mouse drew it.
    const [drawn] = readLessonFile(await save()).lesson.pages[0]!.objects as [InkObject];

    await page.keyboard.press('e');
    // Where the press lands on the page, in points, as the app works it out: from the press itself, the sheet's place and the page's scale.
    await page.evaluate(() => {
      window.addEventListener(
        'pointerdown',
        (event) => {
          const box = document.querySelector('.op-page')!.getBoundingClientRect();
          const scale = Number(document.querySelector<HTMLElement>('.op-surface')!.style.getPropertyValue('--op-scale'));
          Object.assign(window, { __pressed: [(event.clientX - box.left) / scale, (event.clientY - box.top) / scale] });
        },
        { capture: true, once: true },
      );
    });
    // Pressed and lifted on the stroke, well along it.
    await clickPage(page, 250, 222);
    const pressed = await page.evaluate(() => (window as unknown as { __pressed: [number, number] }).__pressed);
    const fromTheApp = await save();
    expect(readLessonFile(fromTheApp).lesson.pages[0]!.objects.map((object) => object.id)).toEqual(['o1', 'o2']);

    // ---- By the tool, from steps ----
    const steps: Step[] = [
      { do: 'drawStroke', points: drawn.points },
      { do: 'rubOut', path: [pressed] },
    ];
    const stepsFile = testInfo.outputPath('steps.json');
    const lessonFile = testInfo.outputPath('Rubbed.op');
    writeFileSync(stepsFile, JSON.stringify(steps));
    const report = JSON.parse(await op('run', stepsFile, '--out', lessonFile)) as { steps: StepResult[] };
    expect(report.steps).toEqual([
      { step: 'drawStroke', did: 'Draw', id: 'o1' },
      { step: 'rubOut', did: 'Erase', ids: ['o2'] },
    ]);

    // The same file, to the byte.
    const fromTheTool = new Uint8Array(readFileSync(lessonFile));
    expect(readLessonFile(fromTheTool).lesson).toEqual(readLessonFile(fromTheApp).lesson);
    expect(Buffer.from(fromTheTool).equals(Buffer.from(fromTheApp)), 'the two files are the same bytes').toBe(true);
  });
});

/**
 * The revealer's cover is no part of a lesson, so no step puts it anywhere.
 * The tool is told where it is when it draws: `--cover`, in points down the
 * page. Its picture of a covered page must be the app's, with the cover
 * where a drag left it.
 */
test.describe('the tool draws a page under the revealer as the app shows it', () => {
  // Tall enough that the whole page is in view, so the app's picture is of all of it.
  test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

  const failure = (run: Promise<string>): Promise<{ stderr: string; code: number } | null> =>
    run.then(
      () => null,
      (error: { stderr: string; code: number }) => error,
    );

  test('wholly covered, and part covered with a button tapped on the part that shows', async ({ page }, testInfo) => {
    const lessonFile = testInfo.outputPath('covered.op');
    const bytes = writeLessonFile({ lesson: revealerLesson(), assets: new Map() });
    writeFileSync(lessonFile, bytes);
    await fakeDisk(page);
    await page.goto('./');
    await openLessonFile(page, 'Covered', bytes);
    await teach(page);
    await page.getByRole('button', { name: 'Revealer' }).click();
    const cover = page.locator('.op-cover');
    /** Where the app has drawn the cover's edge, in points down the page. */
    const edge = (): Promise<number> => cover.evaluate((element: HTMLElement) => parseFloat(element.style.top));
    const pictureOfTheApp = async (): Promise<{ width: number; png: Buffer }> => {
      await page.mouse.move(2, 2);
      const box = (await sheet(page).boundingBox())!;
      expect(box.y + box.height, 'the whole page is in view').toBeLessThanOrEqual(1400);
      return { width: box.width, png: await sheet(page).screenshot({ scale: 'device' }) };
    };
    const draw = async (name: string, width: number, ...how: string[]): Promise<Buffer> => {
      const out = testInfo.outputPath(`${name}.png`);
      await op('draw', lessonFile, '--mode', 'teach', '--width', String(width), '--out', out, ...how);
      return readFileSync(out);
    };

    // The whole page covered, as it is when the revealer is turned on.
    await expect(cover).toBeVisible();
    expect(await edge()).toBe(0);
    const whole = await pictureOfTheApp();
    expectSamePicture(testInfo, await draw('tool-covered', whole.width, '--cover', '0'), whole.png, 'covered');

    // Pulled part of the way down, by hand, and the button that now shows tapped.
    await dragOnPage(page, [[300, 40], [300, 463.5]]);
    await page.mouse.click(...(await pointOnScreen(page, 140, 325)));
    await expect(page.locator('[data-object-id="o3"]')).toBeVisible();
    const pulledTo = await edge();
    expect(pulledTo).toBeGreaterThan(400);
    expect(pulledTo).toBeLessThan(450);
    const part = await pictureOfTheApp();
    expectSamePicture(testInfo, await draw('tool-part-covered', part.width, '--tap', 'o2', '--cover', String(pulledTo)), part.png, 'part-covered');

    // The comparison is not blind to where the cover is: three points further down is another picture.
    const further = await draw('tool-further', part.width, '--tap', 'o2', '--cover', String(pulledTo + 3));
    expect(further).not.toMatchSnapshot('part-covered.png', { threshold, maxDiffPixels });
    // Nor to whether there is one.
    const uncovered = await draw('tool-uncovered', part.width, '--tap', 'o2');
    expect(uncovered).not.toMatchSnapshot('part-covered.png', { threshold, maxDiffPixels });
  });

  test('refuses a cover while preparing, one that is no place on the page, and one pulled further than the app lets it go', async ({}, testInfo) => {
    const lessonFile = testInfo.outputPath('covered.op');
    writeFileSync(lessonFile, writeLessonFile({ lesson: revealerLesson(), assets: new Map() }));
    const out = testInfo.outputPath('never.png');

    const preparing = await failure(op('draw', lessonFile, '--cover', '100', '--out', out));
    expect(preparing?.code).toBe(1);
    expect(preparing?.stderr).toContain('--cover is for --mode teach: the revealer covers a page only while teaching.');

    // Nor is anything else that is not a plain number: nothing at all and a space would both pass for 0, and cover the whole page.
    for (const place of ['-5', 'half', '', ' ', '0x1F', '1e2', '12.', '3 00']) {
      const nowhere = await failure(op('draw', lessonFile, '--mode', 'teach', `--cover=${place}`, '--out', out));
      expect(nowhere?.code, place).toBe(1);
      expect(nowhere?.stderr, place).toContain('--cover must be a number of points down the page, 0 or more, such as 300 or 412.5.');
    }

    // At 612 pixels wide a point is a pixel, so the strip that is always left is 48 points of a page 792 deep.
    const tooFar = await failure(op('draw', lessonFile, '--mode', 'teach', '--cover', '750', '--out', out));
    expect(tooFar?.code).toBe(1);
    expect(tooFar?.stderr).toContain('The cover cannot be pulled 750 points down page 1: drawn this size it stops at 744, so that a strip of it is left to take hold of.');
    expect(await op('draw', lessonFile, '--mode', 'teach', '--cover', '744', '--out', out)).toContain('Drew page 1');
  });
});

test.describe('the tool taps what goes to a page or opens a web link, as the app would', () => {
  const taps = fixtures.find((fixture) => fixture.name === 'taps')!.path;

  test('follows a tap to the page it lands on and back, and draws that page', async ({}, testInfo) => {
    const out = (name: string): string => testInfo.outputPath(`${name}.png`);
    // To the chosen page, which is then the page drawn: the same picture as page 2 asked for by number.
    expect(await op('draw', taps, '--mode', 'teach', '--tap', 'o4', '--out', out('jumped'))).toBe(`The taps end on page 2.\nDrew page 2 as it is while teaching to ${out('jumped')}.\n`);
    await op('draw', taps, '--mode', 'teach', '--page', '2', '--out', out('second'));
    expect(readFileSync(out('jumped')).equals(readFileSync(out('second')))).toBe(true);
    // There and back to where the teacher was, with a button tapped on the way, which stays as it was left.
    expect(await op('draw', taps, '--mode', 'teach', '--tap', 'o2', '--tap', 'o5', '--tap', 'o12', '--out', out('back'))).toBe(
      `The taps end on page 1.\nDrew page 1 as it is while teaching to ${out('back')}.\n`,
    );
    await op('draw', taps, '--mode', 'teach', '--tap', 'o2', '--out', out('shown'));
    expect(readFileSync(out('back')).equals(readFileSync(out('shown')))).toBe(true);
    // A page asked for by number is the page drawn, wherever the taps went.
    expect(await op('draw', taps, '--mode', 'teach', '--tap', 'o4', '--page', '1', '--out', out('asked'))).toBe(`The taps end on page 2.\nDrew page 1 as it is while teaching to ${out('asked')}.\n`);
  });

  test('prints the address a tap would open, and opens nothing', async ({}, testInfo) => {
    const out = testInfo.outputPath('linked.png');
    expect(await op('draw', taps, '--mode', 'teach', '--tap', 'o7', '--out', out)).toBe(
      `In the app, a tap would have opened https://example.com/ in a new tab. Nothing was opened here.\nDrew page 1 as it is while teaching to ${out}.\n`,
    );
  });

  test('refuses a tap that has nowhere to go, and draws nothing', async ({}, testInfo) => {
    const out = testInfo.outputPath('nowhere.png');
    for (const id of ['o10', 'o12', 'o9']) {
      const failed = await op('draw', taps, '--mode', 'teach', '--tap', id, '--out', out).then(
        () => null,
        (error: { stderr: string }) => error,
      );
      expect(failed?.stderr).toContain(`A tap on "${id}" has nowhere to go at that point`);
    }
    expect(existsSync(out)).toBe(false);
  });

  test('describes what each object goes to or opens', async () => {
    const { pages } = JSON.parse(await op('describe', taps)) as LessonDescription;
    const said = Object.fromEntries(pages.flatMap((page) => page.objects).map((object) => [object.id, [object.goesTo, object.opens]]));
    expect(said).toMatchObject({
      o2: [null, null],
      o4: [{ to: 'page', page: 2 }, null],
      o5: [{ to: 'next', page: null }, null],
      o7: [null, 'https://example.com/'],
      o10: [{ to: 'page', page: null }, null],
      o12: [{ to: 'back', page: null }, null],
    });
  });
});

test.describe('a lesson the tool has built is saved before its pages are drawn', () => {
  const failure = (run: Promise<string>): Promise<{ stderr: string; code: number } | null> =>
    run.then(
      () => null,
      (error: { stderr: string; code: number }) => error,
    );
  // Two pages. The second is on its side, so it is not as deep as the first.
  const steps: Step[] = [
    { do: 'addText', at: [72, 60], words: 'Kept' },
    { do: 'addBlankPage', orientation: 'landscape' },
  ];

  for (const [what, how, says] of [
    ['a cover pulled further than a later page lets it go', ['--cover', '600'], 'The cover cannot be pulled 600 points down page 2'],
    ['a tap on a button that is not there', ['--tap', 'o9'], 'There is no object "o9" in this lesson.'],
  ] as const) {
    test(`so ${what} stops the drawing and not the lesson`, async ({}, testInfo) => {
      const stepsFile = testInfo.outputPath('steps.json');
      const lessonFile = testInfo.outputPath('built.op');
      writeFileSync(stepsFile, JSON.stringify(steps));

      const failed = await failure(op('run', stepsFile, '--out', lessonFile, '--draw', testInfo.outputPath('pictures'), '--mode', 'teach', ...how));

      expect(failed?.code).toBe(1);
      expect(failed?.stderr).toContain(says);
      expect(failed?.stderr).toContain(`The lesson was built and is saved at ${lessonFile}. Its pages were not all drawn.`);
      const built = readLessonFile(new Uint8Array(readFileSync(lessonFile))).lesson;
      expect(built.pages).toHaveLength(2);
      expect((built.pages[0]!.objects[0] as TextObject).text).toBe('Kept');
    });
  }
});

test.describe('the tool keeps a library in a folder on disk', () => {
  const steps = (testInfo: TestInfo, name: string, list: Step[]): string => {
    const path = testInfo.outputPath(name);
    writeFileSync(path, JSON.stringify(list));
    return path;
  };
  const BUTTON: Step[] = [
    { do: 'addShape', box: { x: 72, y: 120, width: 120, height: 40 } },
    { do: 'addText', at: [220, 130], words: 'The joule' },
    { do: 'setStartsHidden', id: 'o2', hidden: true },
    { do: 'setTapTarget', button: 'o1', target: 'o2' },
  ];

  test('saves an item to the folder, which it makes, and places it in another lesson on another run', async ({}, testInfo) => {
    const folder = testInfo.outputPath('My Library');
    expect(existsSync(folder)).toBe(false);
    const saving = steps(testInfo, 'saving.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o1', 'o2'], name: 'Reveal: a button' }]);
    const saved = JSON.parse(await op('run', saving, '--out', testInfo.outputPath('first.op'), '--library', folder)) as { savedToLibrary: string[] };
    expect(saved.savedToLibrary).toEqual([`${folder}/Reveal- a button.op`]);
    expect(readdirSync(folder)).toEqual(['Reveal- a button.op']);

    // The item is an ordinary lesson of one page, which the tool checks and describes as any other.
    expect(await op('check', `${folder}/Reveal- a button.op`)).toContain('This is a lesson this version can open.');
    const item = JSON.parse(await op('describe', `${folder}/Reveal- a button.op`)) as LessonDescription;
    expect(item.title).toBe('Reveal- a button');
    expect(item.pages.map((page) => page.objects.map((object) => [object.id, object.box!.left, object.box!.top]))).toEqual([[['o1', 0, 0], ['o2', 148, 10]]]);

    const placing = steps(testInfo, 'placing.json', [{ do: 'placeFromLibrary', name: 'reveal: a button', at: [100, 300] }]);
    const second = testInfo.outputPath('second.op');
    const placed = JSON.parse(await op('run', placing, '--out', second, '--library', folder)) as { steps: StepResult[]; savedToLibrary?: string[] };
    expect(placed.steps).toEqual([{ step: 'placeFromLibrary', did: 'Paste', ids: ['o1', 'o2'] }]);
    expect(placed).not.toHaveProperty('savedToLibrary');
    const [button, answer] = readLessonFile(new Uint8Array(readFileSync(second))).lesson.pages[0]!.objects as [ShapeObject, TextObject];
    expect(button).toMatchObject({ x: 100, y: 300, onTap: { toggle: ['o2'] } });
    expect(answer).toMatchObject({ x: 248, y: 310, hidden: true });
  });

  test('never writes over an item unasked, writes nothing when a step fails, and says when it was given no folder', async ({}, testInfo) => {
    const folder = testInfo.outputPath('My Library');
    const fails = async (...args: string[]): Promise<string> => {
      const failure = await op(...args).then(
        () => null,
        (error: { stderr: string }) => error.stderr,
      );
      expect(failure, 'the run failed').not.toBeNull();
      return failure!;
    };
    await op('run', steps(testInfo, 'saving.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o1'], name: 'Thing' }]), '--out', testInfo.outputPath('a.op'), '--library', folder);
    const first = readFileSync(`${folder}/Thing.op`);

    const again = steps(testInfo, 'again.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o2'], name: 'Other' }, { do: 'saveToLibrary', ids: ['o2'], name: 'thing' }]);
    expect(await fails('run', again, '--out', testInfo.outputPath('b.op'), '--library', folder)).toContain(
      'Step 6 (saveToLibrary) could not be done. There is already an item called "Thing" in the library. To write over it, give the step "replace": true.',
    );
    // The step before it had saved an item, which is not written either: the run did not finish.
    expect(readdirSync(folder)).toEqual(['Thing.op']);
    expect(readFileSync(`${folder}/Thing.op`).equals(first)).toBe(true);

    const replacing = steps(testInfo, 'replacing.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o2'], name: 'thing', replace: true }]);
    await op('run', replacing, '--out', testInfo.outputPath('c.op'), '--library', folder);
    expect(readdirSync(folder)).toEqual(['Thing.op']);
    expect(readFileSync(`${folder}/Thing.op`).equals(first)).toBe(false);

    expect(await fails('run', replacing, '--out', testInfo.outputPath('d.op'))).toContain('Step 5 (saveToLibrary) could not be done. No library folder was given with the steps.');
    expect(await fails('run', replacing, '--out', testInfo.outputPath('e.op'), '--library', `${folder}/Thing.op`)).toContain('is not a folder. --library names the folder the library is kept in.');

    // A folder that is not there has nothing to place from, which is said, and is not made.
    const missing = testInfo.outputPath('Mistyped Library');
    const placing = steps(testInfo, 'placing.json', [{ do: 'placeFromLibrary', name: 'Thing' }]);
    expect(await fails('run', placing, '--out', testInfo.outputPath('f.op'), '--library', missing)).toContain(
      `There is no folder at ${missing} to place an item from. --library names the folder the library is kept in.`,
    );
    expect(existsSync(missing)).toBe(false);
    expect(existsSync(testInfo.outputPath('f.op'))).toBe(false);
    // But steps that save an item first and then place it need no folder to begin with.
    const both = steps(testInfo, 'both.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o1'], name: 'Thing' }, { do: 'placeFromLibrary', name: 'Thing' }]);
    await op('run', both, '--out', testInfo.outputPath('g.op'), '--library', missing);
    expect(readdirSync(missing)).toEqual(['Thing.op']);
  });

  test('saves the lesson and the items together, or neither: a folder that cannot be written costs the lesson too', async ({}, testInfo) => {
    const folder = testInfo.outputPath('Shut Library');
    mkdirSync(folder);
    chmodSync(folder, 0o555);
    const out = testInfo.outputPath('lesson.op');
    try {
      const saving = steps(testInfo, 'saving.json', [...BUTTON, { do: 'saveToLibrary', ids: ['o1'], name: 'Thing' }]);
      const failure = await op('run', saving, '--out', out, '--library', folder).then(
        () => null,
        (error: { stderr: string }) => error.stderr,
      );
      expect(failure).toContain(`Nothing was saved. ${folder}/Thing.op could not be written`);
      expect(existsSync(out)).toBe(false);
      expect(readdirSync(folder)).toEqual([]);
      expect(readdirSync(dirname(out)).filter((name) => name.startsWith('.'))).toEqual([]);
    } finally {
      chmodSync(folder, 0o755);
    }
  });
});

/**
 * The exit test for stage 1 of phase 2: the tool can do everything the app can.
 *
 * A lesson is started from a PDF and worked on with every tool and control
 * the app has: typed, drawn, restyled, resized, dragged, lined up, reordered, undone,
 * written on, drawn on and dragged while teaching, and what was drawn in
 * class kept. Then the tool builds it again from a list of
 * steps, one for each thing that was done by hand. Its pages are then
 * duplicated, moved, resized and deleted, the same way.
 *
 * Where the mouse decided a number (where a click landed, how far a drag
 * went) the steps are given the number the app saved. Everything else they
 * have to arrive at themselves. The two must be the same file to the byte,
 * with every object in the same box, and the same pictures of the first page:
 * while preparing, while teaching, and after its button has been tapped.
 *
 * The list has to use every kind of step there is. So a kind of step added
 * later fails here until it is done by hand above and by the tool below.
 */
test.describe('everything the app can do, the tool can do from steps', () => {
  test.use({ viewport: { width: 1100, height: 1400 }, deviceScaleFactor: 2 });

  const PDF = buildPdf([{ width: 612, height: 792, gray: 0.94, text: 'Forces' }]);

  test('the same file, the same boxes and the same pictures, with every kind of step used', async ({ page }, testInfo) => {
    // Long by what it is: every kind of step done by hand in the app, then by the tool, and every page drawn by both. Twenty seconds on an idle Mac.
    test.slow();
    const text = page.getByRole('region', { name: 'Text' });
    const arrange = page.getByRole('region', { name: 'Arrange' });
    const action = page.getByRole('region', { name: 'Action' });
    /** Draws a shape of the kind last chosen, and goes back to Select with it selected. */
    const drawShape = async (from: [number, number], to: [number, number]): Promise<void> => {
      await stroke(page, from, to);
      await page.keyboard.press('v');
      await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    };
    /** Saves the lesson as it stands, and gives back the file and the lesson in it. */
    const save = async (): Promise<{ bytes: Uint8Array; lesson: Lesson }> => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Meta+s');
      await expect(page.locator('header .state')).toHaveCount(0);
      const bytes = (await readDiskFile(page, 'Forces.op'))!;
      return { bytes, lesson: readLessonFile(bytes).lesson };
    };
    const byId = <T extends LessonObject>(objects: readonly LessonObject[], id: string): T => objects.find((object) => object.id === id) as T;
    /** Drags an object while teaching, from its middle, by an amount in screen pixels. */
    const dragInTeach = async (id: string, by: [number, number]): Promise<void> => {
      const box = (await page.locator(`[data-object-id="${id}"]`).boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + by[0], y + by[1], { steps: 4 });
      await page.mouse.up();
    };

    /** Drags one of the selected object's handles, from its middle, by an amount in screen pixels. */
    const dragHandle = async (name: string, by: [number, number], shift = false): Promise<void> => {
      const box = (await page.locator(`.op-handle[data-handle="${name}"]`).boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await page.mouse.move(x, y);
      await page.mouse.down();
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.move(x + by[0], y + by[1], { steps: 4 });
      await page.mouse.up();
      if (shift) await page.keyboard.up('Shift');
    };

    // ---- In the app, by hand ----
    await fakeDisk(page);
    await page.goto('./');
    await importPdf(page, 'Forces.pdf', PDF);
    await expect(counter(page)).toHaveText('1 / 1');
    await expect(page.locator('canvas.op-background')).toBeVisible();

    // One of everything, each as it is when new: o1 to o7.
    await addText(page, 50, 40, 'Kinetic energy');
    await addText(page, 50, 110, 'Energy cannot be created or destroyed');
    await page.keyboard.press('u');
    await drawShape([50, 200], [150, 240]);
    await page.keyboard.press('u');
    await shapeKindButton(page, 'Ellipse').click();
    await drawShape([220, 190], [320, 250]);
    await page.keyboard.press('u');
    await shapeKindButton(page, 'Line').click();
    await drawShape([50, 300], [200, 330]);
    await page.keyboard.press('b');
    await stroke(page, [50, 380], [110, 360], [190, 390], [280, 370]);
    await page.keyboard.press('l');
    await swatch(page, 'Highlighter width', 'Narrow').click();
    await stroke(page, [48, 55], [140, 57], [230, 56]);
    await page.keyboard.press('v');
    // Saved here to learn where the mouse put each of them, before anything is moved.
    const born = (await save()).lesson.pages[0]!.objects;

    // Changed from the controls.
    await selectRows(page, 'Kinetic energy');
    await text.getByRole('button', { name: 'Bold', exact: true }).click();
    await setField(text.getByLabel('Size'), '30');
    await selectRows(page, 'Energy cannot');
    await setField(arrange.getByLabel('W', { exact: true }), '150');
    await arrange.getByLabel('Fit width to text').check();
    await arrange.getByLabel('Fit width to text').uncheck();
    await action.getByLabel('Hidden when the lesson starts').check();
    await selectRows(page, 'Rectangle');
    await setField(page.getByLabel('Label'), 'Reveal');
    await swatch(page, 'Fill', 'None').click();
    await swatch(page, 'Outline', 'Red').click();
    await whenTapped(page, 'Show or hide objects');
    await action.getByRole('list').getByLabel('Energy cannot').check();
    await selectRows(page, 'Ellipse');
    await setField(arrange.getByLabel('X', { exact: true }), '250.5');
    await setField(arrange.getByLabel('H', { exact: true }), '80');

    // Resized by their handles, each by an awkward amount: the ellipse by a
    // corner, the line by its end with Shift held to keep its direction, and
    // the second text box by its side.
    await dragHandle('bottom-right', [23, 17]);
    await selectRows(page, 'Line');
    await dragHandle('end', [31, 9], true);
    await selectRows(page, 'Energy cannot');
    await dragHandle('right', [37, 5]);

    // The button dragged by an awkward amount. Saved again, to learn how far
    // it went, and where the three handles were let go.
    await page.keyboard.press('Escape');
    await stroke(page, [100, 220], [113, 231]);
    const dragged = (await save()).lesson.pages[0]!.objects;

    // The heading nudged with the arrow keys: held down with Shift, three presses of ten, then one press of one.
    await selectRows(page, 'Kinetic energy');
    await page.keyboard.down('Shift');
    for (let press = 0; press < 3; press++) await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await page.keyboard.press('ArrowDown');

    // Lined up and spaced out.
    await selectRows(page, 'Reveal', 'Ellipse');
    await arrange.getByRole('button', { name: 'Align top edges' }).click();
    await selectRows(page, 'Reveal', 'Ellipse', 'Line');
    await arrange.getByRole('button', { name: 'Distribute horizontally' }).click();
    await arrange.getByRole('button', { name: 'Center on the page horizontally' }).click();

    // Sent to another layer, sent to the back, and dropped among the ink by its row.
    await selectRows(page, 'Line');
    await arrange.getByRole('button', { name: 'Base', exact: true }).click();
    await selectRows(page, 'Ellipse');
    await arrange.getByRole('button', { name: 'Send to back' }).click();
    await dragRow(page, 'Kinetic energy', layerGroup(page, 'Upper').locator('ul'), 'into');

    // A change taken back and put back.
    await selectRows(page, 'Kinetic energy');
    await text.getByRole('button', { name: 'Italic', exact: true }).click();
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('Shift+Meta+z');

    // A second thing for the button to show, then deleted: o8.
    await page.keyboard.press('u');
    await shapeKindButton(page, 'Rectangle').click();
    await drawShape([380, 300], [430, 340]);
    await selectRows(page, 'Reveal');
    await whenTapped(page, 'Show or hide objects');
    await action.getByRole('list').getByLabel('Rectangle').check();
    await selectRows(page, 'Rectangle');
    // Before it goes, it is made to go to a page when tapped, then to open a web link instead, then to do nothing.
    await whenTapped(page, 'Go to a page');
    await whenTapped(page, 'Open a web link');
    await setField(action.getByLabel('Web address'), 'example.com');
    await whenTapped(page, 'Do nothing');
    await page.keyboard.press('Backspace');

    // A second page, with a text box whose words are then changed by typing in it: o9.
    await page.getByRole('button', { name: 'New landscape page' }).click();
    await expect(counter(page)).toHaveText('2 / 2');
    await addText(page, 80, 60, 'Second page');
    // On its words, wherever the system's fonts and the way its lines are set put them: the rest of its box takes no press.
    await wordsOf(page.locator('.op-text', { hasText: 'Second page' })).dblclick();
    await page.keyboard.press('End');
    await page.keyboard.type(' of two');
    await page.keyboard.press('Escape');
    await expect(page.locator('.op-text-editor')).toHaveCount(0);

    // Class ink. On the second page two strokes, one rubbed out: k1 and k2.
    // On the first, one cleared away and one left: k3 and k4.
    await teach(page);
    await page.keyboard.press('b');
    await stroke(page, [100, 200], [200, 230], [320, 210]);
    await stroke(page, [100, 320], [220, 330]);
    await page.keyboard.press('e');
    // Along the whole of the second, so that none of it is left.
    await stroke(page, [100, 320], [220, 330]);
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 2');
    // The ellipse dragged, put back by Reset Page, and dragged again by an
    // awkward amount. Saved again, to learn how far it went.
    await page.keyboard.press('v');
    await dragInTeach('o4', [40, 30]);
    await page.locator('.strip').getByRole('button', { name: 'Reset page for the next class', exact: true }).click();
    await dragInTeach('o4', [57, 23]);
    const movedInClass = byId((await save()).lesson.pages[0]!.objects, 'o4').movedInClass!;
    expect(movedInClass).toHaveLength(2);
    // Reset Lesson takes the class's work off both pages, and one Undo brings it all back.
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menu', { name: 'File' }).getByRole('menuitem', { name: 'Reset Lesson for the Next Class…', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /Undo Reset Lesson/);
    await page.keyboard.press('Meta+z');
    await page.keyboard.press('b');
    await stroke(page, [330, 120], [400, 150], [430, 120]);
    await page.keyboard.press('c');
    await stroke(page, [300, 500], [420, 520]);
    await prep(page);
    await page.keyboard.press('v');

    // Pages. The first is duplicated and its copy moved to the end: p3, with
    // o10 to o16 on it. The landscape page is made a widescreen one. And a
    // page is added and deleted again: p4.
    const choose = async (name: string): Promise<void> => {
      await page.getByRole('button', { name: 'Page', exact: true }).click();
      await page.getByRole('menu', { name: 'Page' }).getByRole('menuitem', { name, exact: true }).click();
    };
    await choose('Duplicate Page');
    await expect(counter(page)).toHaveText('2 / 3');
    await choose('Move Later');
    await expect(counter(page)).toHaveText('3 / 3');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.getByRole('button', { name: 'Page', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'Widescreen 16:9' }).click();
    await page.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(page)).toHaveText('3 / 4');
    await choose('Delete Page');
    await expect(counter(page)).toHaveText('3 / 3');

    // Locks. Everything on the copy is locked from the Page menu, and the
    // button on the first page by its padlock: it must still fire in Teach.
    await choose('Lock Everything on This Page');
    // Back to the first page, which is the one compared box for box and in pictures.
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(counter(page)).toHaveText('1 / 3');
    await layerRow(page, 'Reveal').getByRole('button', { name: 'Locked', exact: true }).click();

    // A shape drawn on the first page while teaching, o17, and kept by dragging its row down to Middle.
    await teach(page);
    await page.keyboard.press('u');
    await stroke(page, [400, 600], [470, 650]);
    await prep(page);
    await page.keyboard.press('v');
    expect(await rowsIn(page, 'Class')).toEqual(['Class ink', 'Rectangle']);
    await dragRow(page, 'Rectangle', layerGroup(page, 'Middle').locator('ul'), 'into');
    expect(await rowsIn(page, 'Class')).toEqual(['Class ink']);

    // Copy, cut, paste and duplicate. The locked button and its hidden answer
    // are copied to the second page, o18 and o19, and duplicated there, o20
    // and o21. The second page's text box is cut and pasted on the first: o22.
    // The browser copies with Command on a Mac and Control elsewhere.
    await selectRows(page, 'Reveal', 'Energy cannot');
    await page.keyboard.press('ControlOrMeta+c');
    await page.keyboard.press('PageDown');
    await expect(counter(page)).toHaveText('2 / 3');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(page.locator('.op-object.is-selected')).toHaveCount(2);
    await page.keyboard.press('Meta+d');
    await expect(page.locator('.op-object:not(.op-ink)')).toHaveCount(5);
    await selectRows(page, 'Second page of two');
    await page.keyboard.press('ControlOrMeta+x');
    await expect(page.locator('.op-object:not(.op-ink)')).toHaveCount(4);
    await page.keyboard.press('PageUp');
    await expect(counter(page)).toHaveText('1 / 3');
    await page.keyboard.press('ControlOrMeta+v');
    await expect(page.locator('.op-object.is-selected')).toHaveText('Second page of two');
    // Option and drag. The pasted text box stays where it is, and a copy of it is dragged off it: o23.
    const pasted = (await page.locator('.op-object.is-selected').boundingBox())!;
    await page.keyboard.down('Alt');
    await page.mouse.move(pasted.x + 10, pasted.y + pasted.height / 2);
    await page.mouse.down();
    await page.mouse.move(pasted.x + 50, pasted.y + pasted.height / 2 + 60, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Duplicate/);
    // Turn and flip. The dragged copy, which is selected, is turned by its
    // handle, by whatever angle the drag comes to. Saved here, to learn what
    // that was. Then it is typed an angle, and the line is flipped.
    // Read from the page, not by saving: saving lets go of what is selected.
    const selected = page.locator('.op-object.is-selected');
    const draggedCopy = await selected.evaluate((drawn: HTMLElement) => ({ x: parseFloat(drawn.style.left), y: parseFloat(drawn.style.top) }));
    const turnHandle = (await page.locator('.op-turn-handle').boundingBox())!;
    await page.mouse.move(turnHandle.x + turnHandle.width / 2, turnHandle.y + turnHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(turnHandle.x + turnHandle.width / 2 + 37, turnHandle.y + turnHandle.height / 2 + 21, { steps: 4 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Turn/);
    const turnedByHand = await selected.evaluate((drawn: HTMLElement) => ({ rotation: Number(/rotate\(([\d.]+)deg\)/.exec(drawn.style.transform)![1]) }));
    await setField(page.getByRole('region', { name: 'Arrange' }).getByLabel('Angle'), '200');
    await selectRows(page, 'Line');
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Flip left to right' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Flip/);
    // A picture, chosen with the Add Picture button: o24, in the middle of the page.
    await addPictureFile(page, 'quarters.png', quartersPng());
    await picturesDrawn(page, 1);
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Add Picture/);
    // Groups. The ellipse and the line are grouped: g1. The heading is grouped
    // with the ellipse, which makes one group of all three, g2, and then
    // ungrouped by itself, which ungroups them all. The two are grouped again: g3.
    await selectRows(page, 'Ellipse', 'Line');
    await page.keyboard.press('Meta+g');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Group/);
    await selectRows(page, 'Kinetic energy', 'Ellipse');
    await page.keyboard.press('Meta+g');
    await selectRows(page, 'Kinetic energy');
    await page.keyboard.press('Shift+Meta+g');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Ungroup/);
    await selectRows(page, 'Ellipse', 'Line');
    await page.keyboard.press('Meta+g');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Group/);
    // A polygon of six equal sides, drawn with a drag of the Shape tool: o25.
    await page.keyboard.press('u');
    await shapeKindButton(page, 'Polygon').click();
    await page.getByRole('group', { name: 'Polygon sides' }).getByRole('button', { name: 'More sides' }).click();
    await drawShape([330, 520], [450, 612]);
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Add Polygon/);
    // A polygon drawn corner by corner, a press for each, and closed by a press on the first: o26.
    await page.keyboard.press('u');
    await shapeKindButton(page, 'Freeform').click();
    for (const corner of [[80, 520], [210, 545], [150, 610], [95, 590], [80, 520]] as Array<[number, number]>) await stroke(page, corner);
    await expect(page.locator('.op-polygon')).toHaveCount(2);
    await page.keyboard.press('v');
    // The library. The picture is saved as an item, which changes nothing in the lesson. The item is
    // then placed by a click, which lands it at the page's corner, o27, and dragged out onto the page, o28.
    await selectRows(page, 'Picture');
    await setDisk(page, { folder: 'Library' });
    await page.locator('header').getByRole('button', { name: 'Library', exact: true }).click();
    const libraryPanel = page.getByRole('complementary', { name: 'Library' });
    await libraryPanel.getByRole('button', { name: 'Choose Folder…' }).click();
    await libraryPanel.getByRole('button', { name: 'Save Selection…' }).click();
    await libraryPanel.getByLabel('Name of the new item').fill('Quarters');
    await page.keyboard.press('Enter');
    const quartersItem = libraryPanel.getByRole('button', { name: 'Quarters', exact: true });
    await quartersItem.click();
    await expect(page.locator('.op-page .op-image')).toHaveCount(2);
    const itemAt = (await quartersItem.boundingBox())!;
    const dropAt = await pointOnScreen(page, 470, 660);
    await page.mouse.move(itemAt.x + itemAt.width / 2, itemAt.y + itemAt.height / 2);
    await page.mouse.down();
    await page.mouse.move((itemAt.x + dropAt[0]) / 2, (itemAt.y + dropAt[1]) / 2, { steps: 3 });
    await page.mouse.move(...dropAt, { steps: 3 });
    await page.mouse.up();
    await expect(page.locator('.op-page .op-image')).toHaveCount(3);
    const itemFromTheApp = (await readFolderFile(page, 'Library', 'Quarters.op'))!;
    // The layers are shown again, as they were, and the panel's own picture of the item is gone.
    await page.locator('header').getByRole('button', { name: 'Library', exact: true }).click();
    await picturesDrawn(page, 3);
    const fromTheApp = await save();

    const boxesInTheApp = await drawnBoxes(page);
    /** A picture of the sheet as the app shows it now, and how wide the sheet is. */
    const pictureOfTheApp = async (): Promise<{ width: number; png: Buffer }> => {
      await page.mouse.move(2, 2);
      await expectSharpBackground(page);
      const box = (await sheet(page).boundingBox())!;
      expect(box.y + box.height, 'the whole page is in view').toBeLessThanOrEqual(1400);
      return { width: box.width, png: await sheet(page).screenshot({ scale: 'device' }) };
    };
    const appInPrep = await pictureOfTheApp();
    await teach(page);
    const appInTeach = await pictureOfTheApp();
    await page.locator('.op-shape').filter({ has: page.locator('.op-shape-label', { hasText: 'Reveal' }) }).click();
    await expect(page.locator('.op-text').filter({ hasText: 'Energy cannot' })).toBeVisible();
    const appAfterTheTap = await pictureOfTheApp();

    // ---- By the tool, from steps ----
    const [first, second, copy] = fromTheApp.lesson.pages as [Lesson['pages'][number], Lesson['pages'][number], Lesson['pages'][number]];
    expect(fromTheApp.lesson.pages.map((each) => each.id)).toEqual(['p1', 'p2', 'p3']);
    expect(second.size).toEqual([960, 540]);
    // The copy's button shows the copy's answer: o12 is the copy of o3, and o11 of o2.
    expect(byId(copy.objects, 'o12').onTap).toEqual({ toggle: ['o11'] });
    expect(copy.objects.every((object) => object.locked === true)).toBe(true);
    // The copy is of the page as prepared: the ellipse moved in class on the first is where it was prepared on the copy.
    expect(byId(first.objects, 'o4').movedInClass).toEqual(movedInClass);
    expect(copy.objects.some((object) => 'movedInClass' in object)).toBe(false);
    expect(first.objects.filter((object) => object.locked).map((object) => object.id)).toEqual(['o3']);
    const boxOf = ({ x, y, width, height }: ShapeObject) => ({ x, y, width, height });
    const question = byId<TextObject>(born, 'o1');
    const law = byId<TextObject>(born, 'o2');
    const button = byId<ShapeObject>(born, 'o3');
    const pen = byId<InkObject>(born, 'o6');
    const highlighter = byId<InkObject>(born, 'o7');
    const buttonDragged = byId<ShapeObject>(dragged, 'o3');
    const ellipseResized = byId<ShapeObject>(dragged, 'o4');
    const lineResized = byId<ShapeObject>(dragged, 'o5');
    const lawResized = byId<TextObject>(dragged, 'o2');
    // Each was resized, and not left as it was drawn or typed.
    expect(ellipseResized.width).not.toBe(byId<ShapeObject>(born, 'o4').width);
    expect(ellipseResized.height).not.toBe(80);
    expect(lineResized.width).not.toBe(byId<ShapeObject>(born, 'o5').width);
    expect(lawResized.width).not.toBe(150);
    const red = byId<ShapeObject>(first.objects, 'o3').stroke;
    // Where the dragged row landed among the ink: how many strokes are above it.
    const heading = byId<TextObject>(first.objects, 'o1');
    const rowsAbove = first.objects.filter((object) => object.layer === 'upper' && object.z > heading.z).length;
    // The text box typed on the second page was cut from there and pasted on the first, where it is o22.
    const { x, y, fontSize, bold, italic, align, color } = byId<TextObject>(first.objects, 'o22');
    // The copy dragged with Option held, and so how far the drag went.
    expect([draggedCopy.x - x, draggedCopy.y - y]).not.toEqual([0, 0]);
    // It was turned by hand, to an angle that is no round number.
    expect(turnedByHand.rotation).toBeGreaterThan(0);
    expect(turnedByHand.rotation % 15).not.toBe(0);
    expect(second.objects.filter((object) => object.layer !== 'class').map((object) => object.id).sort()).toEqual(['o18', 'o19', 'o20', 'o21']);
    // Each copy of the button shows the copy of the answer made with it, and is not locked as the original is.
    const buttonCopies = second.objects.filter((object): object is ShapeObject => object.type === 'shape');
    const answerCopies = second.objects.filter((object): object is TextObject => object.type === 'text');
    expect(buttonCopies.map((object) => object.onTap?.toggle)).toEqual(answerCopies.map((object) => [object.id]));
    expect(answerCopies.every((object) => object.hidden === true)).toBe(true);
    expect(buttonCopies.some((object) => 'locked' in object)).toBe(false);
    // The ellipse and the line are in the third group made, and the heading, which was in the second, is in none.
    expect(first.objects.filter((object) => object.group !== undefined).map((object) => [object.id, object.group])).toEqual([['o4', 'g3'], ['o5', 'g3']]);
    expect(byId(first.objects, 'o1')).not.toHaveProperty('group');
    const classInkOn = (objects: readonly LessonObject[]): InkObject[] =>
      objects.filter((object): object is InkObject => object.type === 'ink' && object.layer === 'class');
    const [onTheSecond] = classInkOn(second.objects);
    const [onTheFirst] = classInkOn(first.objects);
    expect(classInkOn(second.objects).map((each) => each.id)).toEqual(['k1']);
    expect(classInkOn(first.objects).map((each) => each.id)).toEqual(['k4']);
    // The shape drawn in class, kept on Middle, and how many rows are above it there.
    const kept = byId<ShapeObject>(first.objects, 'o17');
    expect(kept.layer).toBe('middle');
    // The text box pasted on top of Middle afterwards, o22, the copy dragged from it, o23, the picture, o24, the polygons, o25 and o26,
    // and the two placed from the library, o27 and o28, were not there yet.
    const keptRowsAbove = first.objects.filter(
      (object) => object.layer === 'middle' && object.z > kept.z && !['o22', 'o23', 'o24', 'o25', 'o26', 'o27', 'o28'].includes(object.id),
    ).length;
    // The item placed by a click is at the page's corner. The one dragged out is where it was let go.
    expect(byId(first.objects, 'o27')).toMatchObject({ type: 'image', x: 0, y: 0 });
    const droppedItem = byId<ImageObject>(first.objects, 'o28');
    // Its middle went under the pointer.
    expect(droppedItem.x).toBeCloseTo(470 - droppedItem.width / 2, 1);
    // The polygon drawn by a drag: six corners, which fill the box around them, as the box the drag made.
    const hexagon = byId<PolygonObject>(first.objects, 'o25');
    expect(hexagon.points).toHaveLength(6);
    const around = boundsAround(hexagon.points);
    const hexagonBox = { x: around.left, y: around.top, width: toHundredths(around.width), height: toHundredths(around.height) };
    // The polygon drawn corner by corner: the four corners that were pressed, and not the press that closed it.
    const quadrilateral = byId<PolygonObject>(first.objects, 'o26');
    expect(quadrilateral.points).toHaveLength(4);
    // Where these three were drawn makes no difference to the file: the app rubbed all of them out again.
    const anywhere = { x: 400, y: 300, width: 50, height: 40 };
    const anyStroke: Array<[number, number]> = [[10, 10], [20, 20]];

    const steps: Step[] = [
      { do: 'addText', at: [question.x, question.y], words: 'Kinetic energy' },
      { do: 'addText', at: [law.x, law.y], words: 'Energy cannot be created or destroyed' },
      { do: 'addShape', box: boxOf(button) },
      { do: 'addShape', shape: 'ellipse', box: boxOf(byId<ShapeObject>(born, 'o4')) },
      { do: 'addShape', shape: 'line', box: boxOf(byId<ShapeObject>(born, 'o5')) },
      { do: 'drawStroke', points: pen.points },
      { do: 'drawStroke', tool: 'highlighter', pen: { color: highlighter.color, width: highlighter.width }, points: highlighter.points },

      { do: 'restyleText', ids: ['o1'], style: { bold: true } },
      { do: 'restyleText', ids: ['o1'], style: { fontSize: 30 } },
      { do: 'setFrameField', id: 'o2', field: 'width', value: 150 },
      { do: 'setFitsWidth', id: 'o2', fits: true },
      { do: 'setFitsWidth', id: 'o2', fits: false },
      { do: 'setStartsHidden', id: 'o2', hidden: true },
      { do: 'labelShapes', ids: ['o3'], label: 'Reveal' },
      { do: 'restyleShapes', ids: ['o3'], style: { fill: null } },
      { do: 'restyleShapes', ids: ['o3'], style: { stroke: red } },
      { do: 'setTapTarget', button: 'o3', target: 'o2' },
      { do: 'setFrameField', id: 'o4', field: 'x', value: 250.5 },
      { do: 'setFrameField', id: 'o4', field: 'height', value: 80 },
      { do: 'resizeObject', id: 'o4', handle: 'bottom-right', to: [ellipseResized.x + ellipseResized.width, ellipseResized.y + ellipseResized.height] },
      { do: 'resizeObject', id: 'o5', handle: 'end', to: [lineResized.x + lineResized.width, lineResized.y + lineResized.height] },
      { do: 'resizeObject', id: 'o2', handle: 'right', to: [lawResized.x + lawResized.width, lawResized.y] },

      { do: 'moveObjects', ids: ['o3'], by: [buttonDragged.x - button.x, buttonDragged.y - button.y] },
      { do: 'moveObjects', ids: ['o1'], by: [30, 0] },
      { do: 'moveObjects', ids: ['o1'], by: [0, 1] },
      { do: 'alignObjects', ids: ['o3', 'o4'], how: 'top' },
      { do: 'distributeObjects', ids: ['o3', 'o4', 'o5'], axis: 'horizontal' },
      { do: 'centreOnPage', ids: ['o3', 'o4', 'o5'], axis: 'horizontal' },
      { do: 'sendToLayer', ids: ['o5'], layer: 'base' },
      { do: 'shiftObjects', ids: ['o4'], shift: 'back' },
      { do: 'restackObjects', ids: ['o1'], layer: 'upper', index: rowsAbove },

      { do: 'restyleText', ids: ['o1'], style: { italic: true } },
      { do: 'undo' },
      { do: 'redo' },

      { do: 'addShape', box: anywhere },
      { do: 'setTapTarget', button: 'o3', target: 'o8' },
      { do: 'setJump', id: 'o8', to: 'next' },
      { do: 'setLink', id: 'o8', address: 'example.com' },
      { do: 'clearTapAction', id: 'o8' },
      { do: 'deleteObjects', ids: ['o8'] },

      { do: 'addBlankPage', orientation: 'landscape', after: 1 },
      { do: 'addText', page: 2, at: [x, y], words: 'Second page', style: { fontSize, bold, italic, align, color } },
      { do: 'editText', page: 2, id: 'o9', words: 'Second page of two' },

      { do: 'drawStroke', page: 2, ink: 'class', pen: { color: onTheSecond!.color, width: onTheSecond!.width }, points: onTheSecond!.points },
      { do: 'drawStroke', page: 2, ink: 'class', points: anyStroke },
      // Along the whole of it, as in the app.
      { do: 'rubOut', page: 2, path: anyStroke, inClass: true },
      // How far the first drag went makes no difference to the file: Reset Page put it back.
      { do: 'moveInClass', ids: ['o4'], by: [10, 10] },
      { do: 'resetPage' },
      { do: 'moveInClass', ids: ['o4'], by: movedInClass },
      { do: 'resetLesson' },
      { do: 'undo' },
      { do: 'drawStroke', ink: 'class', points: anyStroke },
      { do: 'wipeClassInk' },
      { do: 'drawStroke', ink: 'class', pen: { color: onTheFirst!.color, width: onTheFirst!.width }, points: onTheFirst!.points },

      { do: 'duplicatePage', page: 1 },
      { do: 'movePage', page: 2, to: 3 },
      { do: 'setPageSize', page: 2, size: [960, 540] },
      { do: 'addBlankPage', orientation: 'portrait', after: 2 },
      { do: 'deletePage', page: 3 },

      { do: 'setLocked', page: 3, ids: copy.objects.map((object) => object.id), locked: true },
      { do: 'setLocked', ids: ['o3'], locked: true },

      // Drawn in the look the controls were last left at, which the app keeps for the next shape.
      { do: 'addShape', inClass: true, shape: kept.shape, style: { fill: kept.fill, stroke: kept.stroke, strokeWidth: kept.strokeWidth }, box: boxOf(kept) },
      { do: 'restackObjects', ids: ['o17'], layer: 'middle', index: keptRowsAbove },

      { do: 'copyObjects', ids: ['o3', 'o2'] },
      { do: 'pasteObjects', page: 2 },
      { do: 'duplicateObjects', page: 2, ids: ['o18', 'o19'] },
      { do: 'cutObjects', page: 2, ids: ['o9'] },
      { do: 'pasteObjects' },
      { do: 'dragCopies', ids: ['o22'], by: [draggedCopy.x - x, draggedCopy.y - y] },

      { do: 'turnObject', id: 'o23', by: turnedByHand.rotation },
      { do: 'setAngle', id: 'o23', angle: 200 },
      { do: 'flipObject', id: 'o5', across: 'horizontal' },
      // Read from beside the list of steps.
      { do: 'addPicture', file: 'quarters.png' },

      { do: 'groupObjects', ids: ['o4', 'o5'] },
      { do: 'groupObjects', ids: ['o1', 'o4'] },
      { do: 'ungroupObjects', ids: ['o1'] },
      { do: 'groupObjects', ids: ['o4', 'o5'] },

      // In the look the controls were last left at, as the app draws it.
      { do: 'addPolygon', sides: 6, box: hexagonBox, style: { fill: hexagon.fill, stroke: hexagon.stroke, strokeWidth: hexagon.strokeWidth } },
      { do: 'addPolygon', points: quadrilateral.points, style: { fill: quadrilateral.fill, stroke: quadrilateral.stroke, strokeWidth: quadrilateral.strokeWidth } },

      // Into the library folder given with the steps, and out of it again.
      { do: 'saveToLibrary', ids: ['o24'], name: 'Quarters' },
      { do: 'placeFromLibrary', name: 'Quarters' },
      { do: 'placeFromLibrary', name: 'Quarters', at: [droppedItem.x, droppedItem.y] },
    ];
    expect([...new Set(steps.map((step) => step.do))].sort(), 'every kind of step is used').toEqual([...STEP_NAMES].sort());

    const pdfFile = testInfo.outputPath('Forces.pdf');
    const stepsFile = testInfo.outputPath('steps.json');
    // Under the name the app saved it, since a lesson is titled by its file's name.
    const lessonFile = testInfo.outputPath('Forces.op');
    const pictures = testInfo.outputPath('pictures');
    const libraryFolder = testInfo.outputPath('Library');
    writeFileSync(pdfFile, PDF);
    writeFileSync(testInfo.outputPath('quarters.png'), quartersPng());
    writeFileSync(stepsFile, JSON.stringify(steps));
    const report = JSON.parse(await op('run', stepsFile, '--pdf', pdfFile, '--out', lessonFile, '--library', libraryFolder, '--draw', pictures, '--width', String(appInPrep.width))) as {
      steps: StepResult[];
      lesson: LessonDescription;
      savedToLibrary: string[];
      pictures: string[];
    };

    // Each step did what the app's Undo button would have called it.
    expect(report.steps.map((step) => step.did)).toEqual([
      'Add Text', 'Add Text', 'Add Shape', 'Add Shape', 'Add Shape', 'Draw', 'Draw',
      'Change Text', 'Change Text', 'Resize', 'Change Width', 'Change Width', 'Hide at Start', 'Change Label', 'Change Shape', 'Change Shape', 'Change Action', 'Move', 'Resize', 'Resize', 'Resize', 'Resize',
      'Move', 'Move', 'Move', 'Align', 'Distribute', 'Center on Page', 'Change Layer', 'Reorder', 'Reorder',
      'Change Text', 'Undo Change Text', 'Redo Change Text',
      'Add Shape', 'Change Action', 'Change Action', 'Change Action', 'Change Action', 'Delete',
      'Add Page', 'Add Text', 'Edit Text',
      'Draw', 'Draw', 'Erase', 'Move', 'Reset Page', 'Move', 'Reset Lesson', 'Undo Reset Lesson', 'Draw', 'Clear Class Ink', 'Draw',
      'Duplicate Page', 'Move Page', 'Change Page Size', 'Add Page', 'Delete Page',
      'Lock', 'Lock',
      'Add Shape', 'Reorder',
      'Copy', 'Paste', 'Duplicate', 'Cut', 'Paste', 'Duplicate',
      'Turn', 'Turn', 'Flip',
      'Add Picture',
      'Group', 'Group', 'Ungroup', 'Group',
      'Add Polygon', 'Add Polygon',
      'Save to Library', 'Paste', 'Paste',
    ]);

    // The item the tool saved to its library folder is the file the app saved to its own, to the byte.
    expect(report.savedToLibrary).toEqual([`${libraryFolder}/Quarters.op`]);
    expect(Buffer.from(readFileSync(`${libraryFolder}/Quarters.op`)).equals(Buffer.from(itemFromTheApp)), 'the two items are the same bytes').toBe(true);

    // The same file, to the byte.
    const fromTheTool = new Uint8Array(readFileSync(lessonFile));
    expect(readLessonFile(fromTheTool).lesson).toEqual(fromTheApp.lesson);
    expect(Buffer.from(fromTheTool).equals(Buffer.from(fromTheApp.bytes)), 'the two files are the same bytes').toBe(true);

    // Every object on the first page in the box the app draws it in. Class ink is drawn all together, and has no box of its own.
    const drawnOnTheFirst = report.lesson.pages[0]!.objects.filter((object) => !(object.type === 'ink' && object.layer === 'class'));
    expect(drawnOnTheFirst.map((object) => object.id).sort()).toEqual(Object.keys(boxesInTheApp).sort());
    for (const object of drawnOnTheFirst) {
      const drawn = boxesInTheApp[object.id]!;
      for (const side of SIDES) {
        expect(Math.abs(object.box![side] - drawn[side]), `${object.id} ${side}`).toBeLessThan(drawnWithin(side, object.turned));
      }
    }

    // The same picture while preparing, which the run drew along with every other page.
    expect(report.pictures).toEqual([`${pictures}/page-1.png`, `${pictures}/page-2.png`, `${pictures}/page-3.png`]);
    expectSamePicture(testInfo, readFileSync(report.pictures[0]!), appInPrep.png, 'every-step-prep');

    // And while teaching: as the lesson starts, and after the button has been tapped.
    for (const [name, fromTheApp, taps] of [
      ['every-step-teach', appInTeach, []],
      ['every-step-teach-tapped', appAfterTheTap, ['--tap', 'o3']],
    ] as const) {
      const out = testInfo.outputPath(`${name}.png`);
      await op('draw', lessonFile, '--mode', 'teach', ...taps, '--width', String(fromTheApp.width), '--out', out);
      expectSamePicture(testInfo, readFileSync(out), fromTheApp.png, name);
    }
  });
});
