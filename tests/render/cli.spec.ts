import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import type { TestInfo } from '@playwright/test';
import { readLessonFile } from '../../src/format';
import type { ShapeObject, TextObject } from '../../src/format';
import type { LessonDescription, Step, StepResult } from '../../src/headless/steps';
import { fakeDisk, readDiskFile } from './helpers/disk';
import { addText, selectRows, sheet, stroke, teach } from './helpers/page';
import { MODES, PICTURE, fixtures, pictureName } from './helpers/pictures';
import { drawnBoxes } from './helpers/seen';

/**
 * The command line tool, `cli/op.ts`, against the app.
 *
 * The tool has no editor or page drawer of its own. It runs the app's, on a
 * bare page in a hidden copy of Chrome. These tests hold it to that: what it
 * draws must be the picture the app is checked against, and a lesson it
 * builds must be, to the byte, the file the app saves for the same steps.
 */
const root = fileURLToPath(new URL('../../', import.meta.url));
const run = promisify(execFile);

/** Runs the tool and gives back what it printed. */
async function op(...args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, ['cli/op.ts', ...args], { cwd: root });
  return stdout;
}

/** A PNG picture's width in pixels, read from its header. */
const pngWidth = (png: Buffer): number => png.readUInt32BE(16);

const { threshold, maxDiffPixels } = PICTURE;

/**
 * Requires a picture from the tool to be the same as one from the app, as
 * closely as the app's own pages must match their saved pictures.
 *
 * The app's picture is put where Playwright looks for a saved one, in a folder
 * beside this file that is not kept, so that a difference is reported the
 * usual way, with both pictures and what differs between them.
 */
function expectSamePicture(testInfo: TestInfo, fromTheTool: Buffer, fromTheApp: Buffer, name: string): void {
  const path = testInfo.snapshotPath(`${name}.png`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, fromTheApp);
  expect(fromTheTool, name).toMatchSnapshot(`${name}.png`, { threshold, maxDiffPixels });
}

test.describe('the tool draws a page as the app does', () => {
  /** The app's own picture of a fixture page: the one fixtures.spec.ts checks the app against. */
  const appsPicture = (name: string): Buffer =>
    readFileSync(`${root}tests/render/fixtures.spec.ts-snapshots/${name}-chromium-${process.platform}.png`);

  for (const fixture of fixtures) {
    const pages = readLessonFile(new Uint8Array(readFileSync(fixture.path))).lesson.pages;
    for (const [index, lessonPage] of pages.entries()) {
      // Only portrait pages. The app puts those at the top of the window, on
      // whole pixels. It centres a landscape page, which can leave it between
      // pixels, and its saved picture then has a sliver of the window in it
      // that no picture of the page alone could match.
      if (lessonPage.size[0] >= lessonPage.size[1]) continue;
      for (const mode of MODES) {
        test(`${fixture.name} page ${index + 1} in ${mode}`, async ({}, testInfo) => {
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
    const save = async (): Promise<Uint8Array> => {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Meta+s');
      await expect(page.locator('header .state')).toHaveCount(0);
      return (await readDiskFile(page, 'Untitled Lesson.op'))!;
    };

    await addText(page, 60, 50, 'What is energy measured in?');
    await page.keyboard.press('u');
    await stroke(page, [60, 120], [180, 160]);
    await page.getByLabel('Label').fill('Reveal');
    await page.getByLabel('Label').press('Enter');
    await addText(page, 220, 128, 'The joule');
    await action.getByLabel('Hidden when the lesson starts').check();
    await selectRows(page, 'Reveal');
    await action.getByRole('list').getByLabel('The joule').check();
    // Pointing at a target's name outlines it on the page. Move off the name before
    // the panel closes: a known bug leaves the outline behind if it closes first.
    await page.mouse.move(2, 2);
    // Saved here, before anything is lined up, to learn where the mouse put things.
    const placed = readLessonFile(await save()).lesson.pages[0]!.objects;

    await selectRows(page, 'Reveal', 'The joule');
    await page.getByRole('region', { name: 'Arrange' }).getByRole('button', { name: 'Align vertical centres' }).click();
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
    const lessonFile = testInfo.outputPath('built.op');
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
      for (const side of ['left', 'top', 'width', 'height'] as const) {
        expect(Math.abs(object.box![side] - drawn[side]), `${object.id} ${side}`).toBeLessThan(1 / 64 + 0.001);
      }
    }

    // The same pictures, while preparing and while teaching.
    for (const [mode, fromTheApp] of [['prep', appInPrep], ['teach', appInTeach]] as const) {
      const out = testInfo.outputPath(`tool-${mode}.png`);
      await op('draw', lessonFile, '--mode', mode, '--width', String(fromTheApp.width), '--out', out);
      expectSamePicture(testInfo, readFileSync(out), fromTheApp.png, `built-lesson-${mode}`);
    }
  });
});
