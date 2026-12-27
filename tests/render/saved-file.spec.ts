import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { FORMAT_VERSION, readLessonFile, writeLessonFile } from '../../src/format';
import { buildPdf } from '../helpers/minimal-pdf';
import { diskCalls, fakeDisk, readDiskFile } from './helpers/disk';
import { addText, arrange, counter, fitToText, importPdf, prep, selectRows, setField, shapeKindButton as shapeKind, sheet, stroke, swatch, teach, wordsOf, whenTapped } from './helpers/page';

/**
 * Builds a lesson with the app's own tools, one of everything, saves it, and
 * compares the text of the saved file with a copy kept from when the format
 * was last changed, at version 2.
 *
 * The app's code may be rearranged as much as anyone likes, but a lesson made
 * the same way must still be saved as the same file: the same fields, in the
 * same order, with the same numbers. Nothing else pins that. The fixture
 * lessons were written out by hand, in an order the tools do not use.
 *
 * The copy is in saved-file.spec.ts-snapshots/, one for each operating system,
 * because a text box's width depends on the system's fonts. If the file the
 * app writes is ever meant to change, that is a change to the format: see
 * "The lesson file" in the README before making a new copy.
 *
 * The copy has been remade twice, on purpose. A heading whose size was changed
 * after it was typed used to be saved with the width it had before (114.79
 * points on a Mac). It is now saved with the width it is drawn at (206.19).
 * That was the only difference. Then format version 2 moved class ink onto the
 * class layer: each stroke became an ink object there, at the end of its
 * page's objects, `classInk` went, and the version number changed. Those were
 * the only differences.
 *
 * And it was remade for phase 3, where how a new text box and a shape are
 * saved was settled. What a click or a drag makes is saved on the hundredths
 * of a point: the place of each text box and the box of each shape lost their
 * long tails of digits, and two shapes that were then moved landed a
 * hundredth from where they had. And a text box that wraps says so by
 * carrying no `autoWidth`, where one given a width carried it as false.
 * A new text box now starts half as wide as its page, and wraps. So the
 * heading is ticked to fit its words, which this test did not do before: its
 * `autoWidth` is where a ticked box has it, after its other fields. And the
 * text on the second page, which is not ticked, is half that page wide.
 */
const PDF = buildPdf([{ width: 612, height: 792, gray: 0.94, text: 'Forces' }]);

/**
 * The lesson this test saves on a Mac, kept once for each format version as a
 * fixture for the tests that open old files. The one for version 1 is a file
 * version 1 really wrote, stale heading width and all. None is ever remade.
 */
const fixturePath = fileURLToPath(new URL(`../fixtures/v${FORMAT_VERSION}/drawn-in-the-app.op`, import.meta.url));

test.use({ viewport: { width: 1280, height: 900 } });

const text = (page: Page) => page.getByRole('region', { name: 'Text' });
const action = (page: Page) => page.getByRole('region', { name: 'Action' });

/** Draws a shape of the kind last chosen, and goes back to Select with it selected. */
async function drawShape(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await stroke(page, from, to);
  await page.keyboard.press('v');
  await expect(page.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
}

/** Every tool and every kind of edit, in a fixed order, on a lesson made from a one-page PDF. */
async function drawTheLesson(page: Page): Promise<void> {
  await importPdf(page, 'Forces.pdf', PDF);
  await expect(counter(page)).toHaveText('1 / 1');
  await expect(page.locator('canvas.op-background')).toBeVisible();

  // Text told to hug its words, then restyled from the controls.
  await addText(page, 60, 50, 'Kinetic energy');
  await fitToText(page);
  await text(page).getByRole('button', { name: 'Bold', exact: true }).click();
  await text(page).getByRole('button', { name: 'Red', exact: true }).click();
  await setField(text(page).getByLabel('Size'), '30');

  // Text given a width, so it wraps. It starts hidden.
  await addText(page, 60, 130, 'Energy cannot be created or destroyed');
  await text(page).getByRole('button', { name: 'Bold', exact: true }).click();
  await text(page).getByRole('button', { name: 'Ink', exact: true }).click();
  await setField(text(page).getByLabel('Size'), '14');
  await text(page).getByRole('button', { name: 'Italic', exact: true }).click();
  await text(page).getByRole('button', { name: 'Align center', exact: true }).click();
  await setField(arrange(page).getByLabel('W', { exact: true }), '150');
  await action(page).getByLabel('Hidden when the lesson starts').check();

  // A rectangle with a label, a fill and an outline.
  await page.keyboard.press('u');
  await drawShape(page, [60, 230], [170, 272]);
  await setField(page.getByLabel('Label'), 'Reveal');
  await swatch(page, 'Fill', 'Pale blue').click();
  await swatch(page, 'Outline', 'Blue').click();

  // An ellipse with no fill.
  await page.keyboard.press('u');
  await shapeKind(page, 'Ellipse').click();
  await drawShape(page, [230, 220], [340, 290]);
  await swatch(page, 'Fill', 'None').click();
  await swatch(page, 'Outline', 'Red').click();

  // A line, held to an even angle with Shift.
  await page.keyboard.press('u');
  await shapeKind(page, 'Line').click();
  const box = (await sheet(page).boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 330);
  await page.mouse.down();
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 130, box.y + 338, { steps: 4 });
  await page.mouse.move(box.x + 200, box.y + 345, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');

  // Permanent ink: a pen stroke, and a highlighter over the heading.
  await page.keyboard.press('b');
  await stroke(page, [60, 420], [120, 400], [200, 430], [300, 410]);
  await page.keyboard.press('l');
  await swatch(page, 'Highlighter width', 'Narrow').click();
  await stroke(page, [58, 68], [150, 70], [250, 69]);

  // The button shows the hidden text when tapped.
  await page.keyboard.press('v');
  await selectRows(page, 'Reveal');
  await whenTapped(page, 'Show or hide objects');
  await action(page).getByRole('list').getByLabel('Energy cannot').check();

  // A move by an awkward amount, so the saved numbers are not round ones. Command is held for it and
  // for the next, as it is to drag with no pull into line: the move is as far as the pointer goes.
  await page.keyboard.down('Meta');
  await stroke(page, [115, 251], [128, 263]);
  await page.keyboard.up('Meta');

  // Two objects moved together, then lined up. Three spaced evenly.
  await selectRows(page, 'Reveal', 'Ellipse');
  await page.keyboard.down('Meta');
  await stroke(page, [120, 262], [127, 258]);
  await page.keyboard.up('Meta');
  await arrange(page).getByRole('button', { name: 'Align top edges' }).click();
  await selectRows(page, 'Reveal', 'Ellipse', 'Line');
  await arrange(page).getByRole('button', { name: 'Distribute vertically' }).click();

  // One sent to another layer, one sent to the back.
  await selectRows(page, 'Line');
  await arrange(page).getByRole('button', { name: 'Base', exact: true }).click();
  await selectRows(page, 'Ellipse');
  await arrange(page).getByRole('button', { name: 'Send to back' }).click();

  // An edit undone and done again, and one undone for good.
  await selectRows(page, 'Kinetic energy');
  await text(page).getByRole('button', { name: 'Italic', exact: true }).click();
  await page.keyboard.press('Meta+z');
  await page.keyboard.press('Shift+Meta+z');
  await selectRows(page, 'Ellipse');
  await setField(page.getByLabel('Label'), 'Gone again');
  await page.keyboard.press('Meta+z');

  // A second thing for the button to show, then deleted, which must also take it off the button.
  await page.keyboard.press('u');
  await shapeKind(page, 'Rectangle').click();
  await drawShape(page, [380, 330], [430, 370]);
  await selectRows(page, 'Reveal');
  await whenTapped(page, 'Show or hide objects');
  await action(page).getByRole('list').getByLabel('Rectangle').check();
  await selectRows(page, 'Rectangle');
  await page.keyboard.press('Backspace');

  // A blank landscape page with something on it.
  await page.getByRole('button', { name: 'New landscape page' }).click();
  await expect(counter(page)).toHaveText('2 / 2');
  await addText(page, 80, 60, 'Second page');
  // Its words changed by typing in the box again.
  await wordsOf(page.locator('.op-text', { hasText: 'Second page' })).dblclick();
  await page.keyboard.press('End');
  await page.keyboard.type(' of two');
  await page.keyboard.press('Escape');
  await expect(page.locator('.op-text-editor')).toHaveCount(0);

  // Class ink on both pages: two strokes here, one rubbed out, and one on the first page.
  await teach(page);
  await page.keyboard.press('b');
  await swatch(page, 'Pen color', 'Blue').click();
  await swatch(page, 'Pen width', 'Thick').click();
  await stroke(page, [100, 200], [200, 230], [320, 210]);
  await swatch(page, 'Pen color', 'Red').click();
  await stroke(page, [100, 320], [220, 330]);
  await page.keyboard.press('e');
  // Along the whole of it, so that none of it is left.
  await stroke(page, [100, 320], [220, 330]);
  await page.keyboard.press('ArrowLeft');
  await expect(counter(page)).toHaveText('1 / 2');
  await page.keyboard.press('b');
  await stroke(page, [330, 120], [400, 150], [430, 120]);
  await prep(page);
  await page.keyboard.press('v');
}

test('a lesson drawn with the tools is saved as the same file as ever', async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
  await drawTheLesson(page);

  await page.keyboard.press('Meta+s');
  await expect(page.locator('header .state')).toHaveCount(0);
  expect((await diskCalls(page)).at(-1)).toEqual({ window: 'save', suggestedName: 'Forces.op' });
  const bytes = (await readDiskFile(page, 'Forces.op'))!;

  const files = unzipSync(bytes);
  const lessonJson = strFromU8(files['lesson.json']!);
  const lesson: unknown = JSON.parse(lessonJson);

  // The saved text set out one field to a line, so a difference can be read.
  // Fields are kept in the order they were saved in.
  expect(`${JSON.stringify(lesson, null, 2)}\n`).toMatchSnapshot('drawn-in-the-app.txt');
  // And the file holds exactly that, with no spaces or line breaks.
  expect(lessonJson).toBe(JSON.stringify(lesson));
  expect(Object.keys(files).filter((name) => name !== 'lesson.json')).toHaveLength(1);

  // Read and written again by the format code, it is the same file to the byte.
  const opened = readLessonFile(bytes);
  expect(opened.warnings).toEqual([]);
  expect(writeLessonFile(opened)).toEqual(bytes);

  // Kept once, from a Mac, as a fixture: a file that the app itself wrote. Only if it is missing.
  if (process.env.UPDATE_FIXTURES === '1' && !existsSync(fixturePath)) {
    writeFileSync(fixturePath, bytes);
    writeFileSync(fixturePath.replace(/\.op$/, '.expected.json'), `${JSON.stringify(opened.lesson, null, 2)}\n`);
  }
});
