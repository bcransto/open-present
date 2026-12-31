import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page as Window } from '@playwright/test';
import { LAYERS, SHAPE_KINDS, TEXT_ALIGNMENTS, isInkObject, isKnownObject, isShapeObject, isTextObject, readLessonFile } from '../../src/format';
import type { Corner, ImageObject, InkObject, InkPoint, KnownObject, Lesson, LessonObject, ObjectType, Page, PageBackground, PolygonObject, ShapeObject, TapAction, TextObject } from '../../src/format';
import type { LessonDescription, Step, StepResult } from '../../src/headless/steps';
import { NO_PRESSURE, TEXT_LINE_HEIGHT, toHundredths } from '../../src/model';
import { boundsAround } from '../../src/model/geometry';
import { buildPdf } from '../helpers/minimal-pdf';
import { quartersPng, ringSvg } from '../helpers/picture-files';
import { fakeDisk, readDiskFile, readFolderFile, saveToDisk, setDisk } from './helpers/disk';
import {
  addPictureFile,
  counter,
  dragRow,
  expectSharpBackground,
  importPdf,
  layerGroup,
  layers,
  lessonName,
  picturesDrawn,
  pointOnScreen,
  prep,
  rowsIn,
  setField,
  shapeKindButton,
  sheet,
  swatch,
  teach,
  whenTapped,
  wordsOf,
} from './helpers/page';
import { MODES, PICTURE, expectSamePicture } from './helpers/pictures';
import type { Mode } from './helpers/pictures';
import { SIDES, drawnBoxes, drawnWithin } from './helpers/seen';
import type { DrawnBox } from './helpers/seen';
import { op } from './helpers/tool';

/**
 * The exit test for phase 2.
 *
 * One lesson that holds one of everything a lesson file can hold is made
 * twice: in the app, as a teacher would, with the pointer and the keys, and by
 * the command line tool, from a list of steps. The two must be the same file,
 * with every object in the same box and the same picture of every page,
 * while preparing and while teaching. And the file must come through being
 * saved, opened and saved again unchanged.
 *
 * Both save the lesson under one name, which is not the PDF's, and the tool
 * is told no title: the files are the same only if it titles a lesson by
 * its file's name, as Save does. And one locked object is moved with its
 * lock on: in the app with Ignore Locks, by the tool with a step that says
 * locks are ignored.
 *
 * `cli.spec.ts` holds the tool to the app a step at a time: its last test
 * fails if there is a kind of step it does not use. This one goes by the
 * file instead. Below is everything format version 2 can hold, from
 * `src/format/types.ts` and `validate.ts`, and where it is in the lesson. A
 * thing added to the format belongs in this list and in the lesson:
 * `whatIsMissingFrom`, at the end of this file, does not compile for a kind
 * of object, a field of one, or a field of a page, a background, a tap or
 * the lesson itself, that it has not been told of, and fails for one the
 * lesson does not hold.
 *
 *   What a file can hold                     In the lesson                  App   Tool
 *   ---------------------------------------  -----------------------------  ----  ----
 *   A page from a PDF, the PDF's size        pages 1 and 2                  yes   yes
 *   A blank page: Letter, widescreen,        pages 3 and 4 (Letter is the   yes   yes
 *     or a size typed in points                size both start at). To the
 *                                              file each is only a size.
 *   The layers Base, Middle, Upper, Class    page 1, and page 2 for Class   yes   yes
 *   Text: hugging its words or wrapping at   o1 was told to hug, o2 wraps,  yes   yes
 *     a width, bold, italic, each way of       over two lines, and o3 is
 *     setting its lines, a colour              set right
 *   Text at the width a new box is given:    o14 and o32 are half their     yes   yes
 *     half its page, or as far as its edge     pages, and o3 stops at the
 *                                              edge of its
 *   Text that wraps, saved the one way it    o2 was given a width, and o33  yes   yes
 *     now is, however it came to wrap          was ticked and unticked.
 *                                              Neither has an `autoWidth`.
 *   Text with marks on its words             o2 is underlined, which is a   yes   yes
 *                                              mark on every word of it.
 *                                              The tool marks whole boxes
 *                                              only; marks on some words
 *                                              are made by typing in the
 *                                              app (formatted-text.spec.ts)
 *   Shape: rectangle, ellipse, line, with    o4, o5, o6                     yes   yes
 *     a fill or none, an outline or none,
 *     an outline's width, a label              (o4 and o5 have labels)
 *   A line that runs up and to the left      o6                             yes   yes
 *   Ink: permanent, in each look             o7, o8 (a highlighter)         yes   yes
 *   Ink with a pen's pressure                o9                             (1)   yes
 *   Picture: a PNG and an SVG, and one       o10, o11, and o16 shows o10's  yes   yes
 *     file shown by two pictures               file again
 *   Polygon: equal sides, and corner by      o12, o13                       yes   yes
 *     corner
 *   `rotation` on each kind that keeps one   o3 text, o5 ellipse, o31       yes   yes
 *                                              rectangle, o8 ink, o11
 *                                              picture, o13 polygon
 *   A flip (which only moves points)         o6 line, o7 ink, o13 polygon   yes   yes
 *   A flip of a picture, which is saved:     o11, turned, left to right,    yes   yes
 *     `flipHorizontal`, `flipVertical`         and o16, top to bottom
 *   `crop` on a picture                      not in the lesson: the tool    yes   no
 *                                              has no step that crops.
 *                                              `crop.spec.ts` has it
 *   `hidden` on each kind                    o2, o5, o8, o11, o13           yes   yes
 *   `locked` on each kind                    o1, o4, o7, o10, o12, and      yes   yes
 *                                              o23 on Class
 *   `group` on each kind                     o5, o6, o9, o10 and o12 are    yes   yes
 *                                              one, o18 and o19 another
 *   `onTap`, on each kind that takes a tap   o3 text, o4 shape, o10         yes   yes
 *                                              picture, o12 polygon (two
 *                                              targets)
 *   `jump`, on each kind that takes a tap:   o14 text (next), o15 shape     yes   yes
 *     to a place, to a chosen page, back       (first), o16 picture (page
 *                                              1), o17 polygon (back)
 *   `link`, on each kind that takes a tap    o2 text (typed bare), o5       yes   yes
 *                                              shape, o11 picture, o13
 *                                              polygon
 *   `movedInClass` on each kind that moves   o14 text, o15 shape, o16       yes   yes
 *                                              picture, o17 polygon, and
 *                                              the group o18 with o19
 *   Class ink                                k1, and k2, a dot              yes   yes
 *   A shape and a polygon made in class      o21 to o25, o21 then dragged   yes   yes
 *   Something made in class and kept         o22, on Middle                 yes   yes
 *   A library item placed                    o26 to o29 on page 3           yes   yes
 *   A landscape page, with slanted edges     page 3: o30 and o31            yes   yes
 *   A kind of object, or a field, from a     not in the lesson: neither     no    no
 *     newer version                            makes one. The fixtures hold
 *                                              them, and both keep them.
 *
 * (1) Only from a pen that says how hard it presses. The classroom panel and
 * a mouse say nothing, and get 0.5. Here Chrome is told that a pen pressed,
 * through its own debugging door, which is as near as a test can come.
 *
 * What this does not hold:
 *
 *   - A page part-way through a sequenced reveal. Objects that appear one
 *     after another are stage 11, which is not built. When it is, the lesson
 *     wants a page of them, and a picture from the app and the tool part-way
 *     through.
 *   - A label on a line. The app offers a line none, so the lesson has none
 *     on one, though the format would hold it.
 *   - A JPEG, a WebP or a GIF, and a picture too big to keep as it came. They
 *     are taken in by the code that takes in a PNG, and `pictures.spec.ts`
 *     adds each.
 *   - Chrome's own windows for a file and a folder, a folder on the Mac's
 *     disk, the classroom panel, and the Epson pens. See Tests in the README.
 */
test.describe('one of everything, made in the app and by the tool', () => {
  // Deep enough that the whole of every page is in view, so the app's picture is of all of it.
  test.use({ viewport: { width: 1100, height: 1500 }, deviceScaleFactor: 2 });

  // Two pages, the second smaller than Letter: a page takes its size from the PDF.
  const PDF = buildPdf([
    { width: 612, height: 792, gray: 0.95, text: 'Exit' },
    { width: 540, height: 720, gray: 0.97, text: 'In class' },
  ]);

  // The colours the controls offer, by the names on their swatches.
  const RED = '#c0392b';
  const GREEN = '#1e7b34';
  const BLUE = '#0b6e8f';
  // What the lesson is saved as, by both. Not the PDF's name, which is what a lesson from a PDF is called until it is saved.
  const LESSON_TITLE = 'One of everything';
  const LESSON_FILE = `${LESSON_TITLE}.op`;

  const PURPLE = '#6b3fa0';
  const PALE_GREEN = '#dff2e1';
  const PALE_YELLOW = '#fdf0c4';
  const PALE_PURPLE = '#e9e2f5';
  const HIGHLIGHTER = '#ffd60a80';

  test('the same file, the same boxes and the same pictures of every page, and saved again unchanged', async ({ page: window }, testInfo) => {
    // Long by what it is: one of everything made by hand in the app, then by the tool, and every page drawn by both. Thirty seconds on an idle Mac.
    test.slow();
    const text = window.getByRole('region', { name: 'Text' });
    const shape = window.getByRole('region', { name: 'Shape' });
    const arrange = window.getByRole('region', { name: 'Arrange' });
    const action = window.getByRole('region', { name: 'Action' });
    const strip = window.locator('.strip');

    /** An object's row in the Layers panel. */
    const row = (id: string) => layers(window).locator(`[data-row-id="${id}"]`);
    /** Selects objects by their rows: the first by a click, the rest by Command and a click. */
    const pick = async (...ids: string[]): Promise<void> => {
      await row(ids[0]!).locator('.pick').click();
      for (const id of ids.slice(1)) await row(id).locator('.pick').click({ modifiers: ['Meta'] });
    };
    /** Presses at a place on the page in view, drags through the rest and lets go. Places are in points. */
    const drag = async (...places: Array<[number, number]>): Promise<void> => {
      const [first, ...rest] = places;
      await window.mouse.move(...(await pointOnScreen(window, ...first!)));
      await window.mouse.down();
      for (const place of rest) await window.mouse.move(...(await pointOnScreen(window, ...place)), { steps: 4 });
      await window.mouse.up();
    };
    /** Types a new text box where the page is clicked, in points, and leaves it selected. */
    const type = async (at: [number, number], ...lines: string[]): Promise<void> => {
      await window.keyboard.press('t');
      await window.mouse.click(...(await pointOnScreen(window, ...at)));
      for (const [index, line] of lines.entries()) {
        if (index > 0) await window.keyboard.press('Enter');
        await window.keyboard.type(line);
      }
      await window.keyboard.press('Escape');
      await expect(window.locator('.op-text-editor')).toHaveCount(0);
    };
    /** Draws a shape of this kind with the Shape tool while preparing, by a drag, and goes back to Select. */
    const drawShape = async (kind: 'Rectangle' | 'Ellipse' | 'Line' | 'Polygon', from: [number, number], to: [number, number]): Promise<void> => {
      await window.keyboard.press('u');
      await shapeKindButton(window, kind).click();
      await drag(from, to);
      await window.keyboard.press('v');
      await expect(window.locator('.op-viewport')).toHaveAttribute('data-tool', 'select');
    };
    /** Draws a polygon corner by corner, a press for each, and closes it by a press on the first. */
    const drawFreeform = async (...corners: Array<[number, number]>): Promise<void> => {
      for (const corner of [...corners, corners[0]!]) await drag(corner);
    };
    /** Ticks what the selected button shows or hides, by the place of each in the list: several things share a name. */
    const tick = async (...ids: string[]): Promise<void> => {
      for (const id of ids) {
        await row(id).hover();
        const name = (await row(id).locator('.name').textContent())!;
        const places = await layers(window).locator('.row .name').allTextContents();
        const before = (await layers(window).locator('.row').evaluateAll((rows) => rows.map((each) => (each as HTMLElement).dataset.rowId))).indexOf(id);
        // Its place among the rows of its name, which is its place among the list's entries of that name.
        const nth = places.slice(0, before).filter((each) => each === name).length;
        await whenTapped(window, 'Show or hide objects');
        await action.getByRole('list').getByLabel(name, { exact: true }).nth(nth).check();
      }
    };
    /** Saves the lesson as it stands, and gives back the file and the lesson in it. */
    const save = async (): Promise<{ bytes: Uint8Array; lesson: Lesson }> => {
      await window.keyboard.press('Escape');
      await saveToDisk(window);
      const bytes = (await readDiskFile(window, LESSON_FILE))!;
      return { bytes, lesson: readLessonFile(bytes).lesson };
    };
    /** Drags an object while teaching, from its middle, by an amount in screen pixels. A text box is dragged by the middle of its words. */
    const dragInTeach = async (id: string, by: [number, number]): Promise<void> => {
      const drawn = window.locator(`[data-object-id="${id}"]`);
      const box = (await ((await wordsOf(drawn).count()) > 0 ? wordsOf(drawn) : drawn).boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      await window.mouse.move(x, y);
      await window.mouse.down();
      await window.mouse.move(x + by[0], y + by[1], { steps: 4 });
      await window.mouse.up();
    };
    const turnTo = async (number: number, total = 4): Promise<void> => {
      for (let turn = 0; turn < total; turn++) await window.keyboard.press('PageUp');
      for (let turn = 1; turn < number; turn++) await window.keyboard.press('PageDown');
      await expect(counter(window)).toHaveText(`${number} / ${total}`);
    };

    // ---- In the app, by hand ----
    await fakeDisk(window);
    await window.goto('./');
    // The lesson is saved under a name that is not the PDF's. A lesson's title is in its file, and Save
    // sets it to the name the file is saved under. The tool is given the same PDF and the same name for
    // its file below, and no title: the two files are the same bytes only if it titles a lesson as Save does.
    await importPdf(window, 'Exit.pdf', PDF);
    await setDisk(window, { saveAs: LESSON_FILE });
    await expect(counter(window)).toHaveText('1 / 2');
    await expect(window.locator('canvas.op-background')).toBeVisible();

    // Page 1, as it is prepared. Each thing as it is when new: o1 to o13.
    await type([80, 90], 'Exit test');
    await type([80, 170], 'Wraps at a width', 'and is set in the middle');
    // Inside the heading's box, which is half the page wide, and clear of its words: a click there starts a box of its own.
    await type([360, 100], 'Show the note');
    await drawShape('Rectangle', [80, 250], [220, 300]);
    await drawShape('Ellipse', [290, 180], [420, 260]);
    // A line that runs up and to the left.
    await drawShape('Line', [240, 340], [80, 310]);
    await window.keyboard.press('b');
    await drag([80, 470], [150, 450], [240, 480], [330, 455]);
    await window.keyboard.press('l');
    await swatch(window, 'Highlighter width', 'Narrow').click();
    await drag([78, 91], [200, 93], [240, 92]);
    await window.keyboard.press('b');
    await swatch(window, 'Pen color', 'Blue').click();
    await swatch(window, 'Pen width', 'Thick').click();
    await strokeWithAPen(window, [[380, 430, 0.2], [430, 455, 0.9], [480, 425, 0.6], [530, 450, 0.3]]);
    await window.keyboard.press('v');
    await addPictureFile(window, 'quarters.png', quartersPng());
    await picturesDrawn(window, 1);
    await addPictureFile(window, 'ring.svg', ringSvg());
    await picturesDrawn(window, 2);
    await window.keyboard.press('u');
    await shapeKindButton(window, 'Polygon').click();
    await window.getByRole('group', { name: 'Polygon sides' }).getByRole('button', { name: 'More sides' }).click();
    await drawShape('Polygon', [360, 520], [480, 612]);
    await window.keyboard.press('u');
    await shapeKindButton(window, 'Freeform').click();
    await drawFreeform([90, 540], [220, 565], [160, 630], [105, 610]);
    await expect(window.locator('.op-polygon')).toHaveCount(2);
    await window.keyboard.press('v');
    // Saved here, to learn where the pointer put each of them, before anything is changed.
    const born = (await save()).lesson.pages[0]!.objects;
    expect(born.map((object) => object.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10', 'o11', 'o12', 'o13']);

    // Changed from the controls. The heading, told to hug its words and put on Upper.
    await pick('o1');
    await arrange.getByLabel('Fit width to text').check();
    await text.getByRole('button', { name: 'Bold', exact: true }).click();
    await setField(text.getByLabel('Size'), '30');
    await text.getByRole('group', { name: 'Color' }).getByRole('button', { name: 'Red', exact: true }).click();
    await arrange.getByRole('button', { name: 'Upper', exact: true }).click();
    // The note: it wraps at a width, is set in the middle, and starts hidden.
    await pick('o2');
    await setField(arrange.getByLabel('W', { exact: true }), '170');
    await text.getByRole('button', { name: 'Italic', exact: true }).click();
    await text.getByRole('button', { name: 'Underline', exact: true }).click();
    await text.getByRole('button', { name: 'Align center', exact: true }).click();
    await action.getByLabel('Hidden when the lesson starts').check();
    // A text box that is a button, set right and turned. It shows the highlighter.
    await pick('o3');
    await text.getByRole('button', { name: 'Align right', exact: true }).click();
    await setField(text.getByLabel('Size'), '14');
    await setField(arrange.getByLabel('Angle'), '12');
    await tick('o8');
    // The rectangle: a button with a label, which shows the note.
    await pick('o4');
    await setField(window.getByLabel('Label'), 'Reveal');
    await swatch(window, 'Fill', 'Pale yellow').click();
    await swatch(window, 'Outline', 'Red').click();
    await setField(shape.getByLabel('Width'), '3');
    await tick('o2');
    // The ellipse: no outline, turned, labelled, and hidden at the start.
    await pick('o5');
    await swatch(window, 'Fill', 'Pale green').click();
    await swatch(window, 'Outline', 'None').click();
    await setField(arrange.getByLabel('Angle'), '30');
    await setField(window.getByLabel('Label'), 'Oval');
    await action.getByLabel('Hidden when the lesson starts').check();
    // The line: flipped, and sent to Base.
    await pick('o6');
    await swatch(window, 'Outline', 'Purple').click();
    await setField(shape.getByLabel('Width'), '4');
    await arrange.getByRole('button', { name: 'Flip top to bottom' }).click();
    await arrange.getByRole('button', { name: 'Base', exact: true }).click();
    // The ink: one stroke flipped, and the highlighter turned and hidden.
    await pick('o7');
    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    await pick('o8');
    await setField(arrange.getByLabel('Angle'), '8');
    await action.getByLabel('Hidden when the lesson starts').check();
    // The pictures, put where they are wanted. The first is a button that shows the second, which is turned, flipped and hidden.
    await pick('o10');
    await setField(arrange.getByLabel('X', { exact: true }), '440');
    await setField(arrange.getByLabel('Y', { exact: true }), '180');
    await tick('o11');
    await pick('o11');
    await setField(arrange.getByLabel('X', { exact: true }), '430');
    await setField(arrange.getByLabel('Y', { exact: true }), '240');
    await setField(arrange.getByLabel('W', { exact: true }), '90');
    await setField(arrange.getByLabel('Angle'), '340');
    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    await action.getByLabel('Hidden when the lesson starts').check();
    // The polygons. The first is a button that shows two things. The second has no fill, and is turned, flipped and hidden.
    await pick('o12');
    await swatch(window, 'Fill', 'Pale purple').click();
    await tick('o13', 'o5');
    await pick('o13');
    await swatch(window, 'Fill', 'None').click();
    await swatch(window, 'Outline', 'Green').click();
    await setField(shape.getByLabel('Width'), '2.5');
    await setField(arrange.getByLabel('Angle'), '45');
    await arrange.getByRole('button', { name: 'Flip left to right' }).click();
    await action.getByLabel('Hidden when the lesson starts').check();
    // One of each kind that takes a tap opens a web link when tapped: the four that start hidden. One address is typed bare, and is given https://.
    for (const [id, typed] of [['o2', 'example.com/note'], ['o5', 'https://example.com/oval'], ['o11', 'http://example.org/picture?of=it#here'], ['o13', 'https://example.com/']] as const) {
      await pick(id);
      await whenTapped(window, 'Open a web link');
      await setField(action.getByLabel('Web address'), typed);
    }
    // One of each kind that can be in a group is in one. There is no text box in it: page 2 has a group with one.
    await pick('o5', 'o6', 'o9', 'o10', 'o12');
    await window.keyboard.press('Meta+g');
    await expect(window.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', /^Undo Group/);
    // And one of each kind is locked, by its padlock. The rectangle is a button, which must still work in Teach.
    for (const id of ['o1', 'o4', 'o7', 'o10', 'o12']) await row(id).getByRole('button', { name: 'Locked', exact: true }).click();
    // A locked object is moved without its lock being taken off: with Ignore Locks on, the title is dragged by its words.
    const beforeTheDrag = (await save()).lesson.pages[0]!.objects;
    await window.getByRole('button', { name: 'Ignore Locks', exact: true }).click();
    // Command is held, as it is to drag with no pull into line, so the move is as far as the pointer goes.
    await window.keyboard.down('Meta');
    await drag([100, 100], [112, 107]);
    await window.keyboard.up('Meta');
    await window.getByRole('button', { name: 'Ignore Locks', exact: true }).click();

    // Page 2, as it is prepared: o14 to o20.
    await window.keyboard.press('Escape');
    await window.keyboard.press('PageDown');
    await expect(counter(window)).toHaveText('2 / 2');
    await type([80, 90], 'Drag me');
    await drawShape('Rectangle', [80, 140], [170, 185]);
    await addPictureFile(window, 'quarters.png', quartersPng());
    await picturesDrawn(window, 1);
    await window.keyboard.press('u');
    await shapeKindButton(window, 'Polygon').click();
    for (let fewer = 0; fewer < 3; fewer++) await window.getByRole('group', { name: 'Polygon sides' }).getByRole('button', { name: 'Fewer sides' }).click();
    await drawShape('Polygon', [320, 130], [400, 200]);
    await drawShape('Rectangle', [80, 240], [150, 285]);
    await type([162, 262], 'With me');
    await drawShape('Rectangle', [320, 240], [390, 285]);
    await pick('o16');
    await setField(arrange.getByLabel('X', { exact: true }), '220');
    await setField(arrange.getByLabel('Y', { exact: true }), '140');
    await arrange.getByRole('button', { name: 'Flip top to bottom' }).click();
    // One of each kind that takes a tap goes to a page when tapped: to the next, which a jump starts as, to a place, to a chosen page, and back.
    const goTo = action.getByLabel('Go to', { exact: true });
    await pick('o14');
    await whenTapped(window, 'Go to a page');
    for (const [id, place] of [['o15', 'The first page'], ['o16', 'Page 1'], ['o17', 'Back to where I was']] as const) {
      await pick(id);
      await whenTapped(window, 'Go to a page');
      await goTo.selectOption({ label: place });
    }
    await pick('o18', 'o19');
    await window.keyboard.press('Meta+g');
    await row('o20').getByRole('button', { name: 'Locked', exact: true }).click();

    // Page 2, in class. Each kind that can be dragged is dragged, and the group goes together. The locked one stays.
    await teach(window);
    // How many screen pixels there are to a point of this page while teaching, to say how far a drag of so many pixels goes.
    const pixelsToThePoint = (await sheet(window).boundingBox())!.width / 540;
    await window.keyboard.press('v');
    await dragInTeach('o14', [37, 21]);
    await dragInTeach('o15', [29, -17]);
    await dragInTeach('o16', [-19, 33]);
    await dragInTeach('o17', [23, 27]);
    await dragInTeach('o18', [31, 41]);
    await dragInTeach('o20', [40, 40]);
    // Class ink: a stroke, and a dot. k1 and k2.
    await window.keyboard.press('b');
    await swatch(window, 'Pen color', 'Red').click();
    await swatch(window, 'Pen width', 'Fine').click();
    await drag([80, 440], [160, 420], [250, 450]);
    await swatch(window, 'Pen color', 'Green').click();
    await swatch(window, 'Pen width', 'Medium').click();
    await drag([300, 440]);
    // One of each thing the Shape tool draws in class: o21 to o25.
    const kindInClass = (name: string) => strip.getByRole('group', { name: 'Shape kind' }).getByRole('button', { name, exact: true });
    await window.keyboard.press('u');
    await kindInClass('Rectangle').click();
    await drag([80, 480], [150, 520]);
    await kindInClass('Ellipse').click();
    await drag([180, 475], [250, 525]);
    await kindInClass('Line').click();
    await drag([280, 520], [350, 480]);
    await kindInClass('Polygon').click();
    await drag([380, 470], [450, 530]);
    await kindInClass('Freeform').click();
    await drawFreeform([90, 560], [170, 570], [140, 620]);
    await expect(window.locator('.op-polygon')).toHaveCount(3);
    // Saved here, to learn where the rectangle was drawn, before it is dragged: one made in class is simply moved.
    const inClass = (await save()).lesson.pages[1]!.objects;
    await window.keyboard.press('v');
    await dragInTeach('o21', [17, 13]);

    // Back in Prep, the ellipse is kept, by dragging its row down to Middle, and the line is locked where it is.
    await prep(window);
    await window.keyboard.press('v');
    expect(await rowsIn(window, 'Class')).toEqual(['Class ink', 'Polygon', 'Polygon', 'Line', 'Ellipse', 'Rectangle']);
    await dragRow(window, 'Ellipse', layerGroup(window, 'Middle').locator('ul'), 'into');
    expect(await rowsIn(window, 'Class')).toEqual(['Class ink', 'Polygon', 'Polygon', 'Line', 'Rectangle']);
    await row('o23').getByRole('button', { name: 'Locked', exact: true }).click();

    // Page 3: a widescreen page. The button and its note, from page 1, are saved to the library as an item,
    // which is then placed by a click, o26 and o27, and dragged out onto the page, o28 and o29.
    await window.getByRole('button', { name: 'New landscape page' }).click();
    await expect(counter(window)).toHaveText('3 / 3');
    await window.getByRole('button', { name: 'Page', exact: true }).click();
    await window.getByRole('menuitemradio', { name: 'Widescreen 16:9' }).click();
    await turnTo(1, 3);
    await pick('o4', 'o2');
    await setDisk(window, { folder: 'Library' });
    await window.locator('header').getByRole('button', { name: 'Library', exact: true }).click();
    const library = window.getByRole('complementary', { name: 'Library' });
    await library.getByRole('button', { name: 'Choose Folder…' }).click();
    await library.getByRole('button', { name: 'Save Selection…' }).click();
    await library.getByLabel('Name of the new item').fill('Reveal');
    await window.keyboard.press('Enter');
    const item = library.getByRole('button', { name: 'Reveal', exact: true });
    await expect(item).toBeVisible();
    await window.keyboard.press('Escape');
    await turnTo(3, 3);
    await item.click();
    await expect(window.locator('.op-page .op-shape')).toHaveCount(1);
    const itemAt = (await item.boundingBox())!;
    const dropAt = await pointOnScreen(window, 620, 300);
    await window.mouse.move(itemAt.x + itemAt.width / 2, itemAt.y + itemAt.height / 2);
    await window.mouse.down();
    await window.mouse.move((itemAt.x + dropAt[0]) / 2, (itemAt.y + dropAt[1]) / 2, { steps: 3 });
    await window.mouse.move(...dropAt, { steps: 3 });
    await window.mouse.up();
    await expect(window.locator('.op-page .op-shape')).toHaveCount(2);
    const itemFromTheApp = (await readFolderFile(window, 'Library', 'Reveal.op'))!;
    await window.locator('header').getByRole('button', { name: 'Library', exact: true }).click();
    // And two things with slanted edges, a triangle and a turned rectangle, o30 and o31: a landscape page
    // is put in the middle of the page area, and slanted edges are where a sheet that is a fraction of a
    // pixel out shows most. Saved before the rectangle is turned, to learn where it was drawn.
    await window.keyboard.press('Escape');
    await drawShape('Polygon', [700, 60], [860, 200]);
    await drawShape('Rectangle', [130, 330], [310, 430]);
    const onThird = (await save()).lesson.pages[2]!.objects;
    await pick('o31');
    await setField(arrange.getByLabel('Angle'), '17');

    // Page 4: a page of a size typed in points, with a line of text on it. o32.
    await window.keyboard.press('Escape');
    await window.getByRole('button', { name: 'New portrait page' }).click();
    await expect(counter(window)).toHaveText('4 / 4');
    await window.getByRole('button', { name: 'Page', exact: true }).click();
    await setField(window.getByLabel('Page width'), '500');
    await setField(window.getByLabel('Page height'), '650');
    await window.keyboard.press('Escape');
    await type([60, 80], 'A page of a size that was typed');
    // And a text box that came to wrap the other way. One given a width, as o2 was, and one told to fit its
    // words and then not to, o33, are saved alike: neither says anything of whether it hugs its words.
    await type([60, 150], 'Told not to fit its words');
    await arrange.getByLabel('Fit width to text').check();
    await arrange.getByLabel('Fit width to text').uncheck();

    const fromTheApp = await save();

    // What the app shows of each page, while preparing and while teaching: a picture, and the box each object is drawn in.
    /** A picture of the sheet as the app shows it now, how big the page area is, and the box of everything drawn on it. */
    const seenInTheApp = async (lessonPage: Page): Promise<Seen> => {
      await window.mouse.move(2, 2);
      await picturesDrawn(window, lessonPage.objects.filter((object) => object.type === 'image').length);
      if (lessonPage.background) await expectSharpBackground(window);
      const box = (await sheet(window).boundingBox())!;
      expect(box.y + box.height, 'the whole page is in view').toBeLessThanOrEqual(1500);
      const area = (await window.locator('.op-viewport').boundingBox())!;
      return { area: `${area.width}x${area.height}`, png: await sheet(window).screenshot({ scale: 'device' }), boxes: await drawnBoxes(window) };
    };
    const inTheApp: Record<Mode, Seen[]> = { prep: [], teach: [] };
    for (const mode of MODES) {
      if (mode === 'teach') await teach(window);
      for (const [index, lessonPage] of fromTheApp.lesson.pages.entries()) {
        await turnTo(index + 1);
        inTheApp[mode].push(await seenInTheApp(lessonPage));
      }
    }
    // The locked button still works while teaching: a tap on it shows the note.
    await turnTo(1);
    await expect(window.locator('[data-object-id="o2"]')).toBeHidden();
    await window.locator('[data-object-id="o4"]').click();
    await expect(window.locator('[data-object-id="o2"]')).toBeVisible();
    const afterTheTap = await seenInTheApp(fromTheApp.lesson.pages[0]!);
    await prep(window);

    // ---- By the tool, from steps ----
    // Where the pointer decided a number, the steps are given the number the app saved: where a press landed,
    // the points of a stroke, how far a drag went. Each of those is first held to what the pointer did.
    // Everything else the steps have to arrive at themselves.
    const [first, second, third, fourth] = fromTheApp.lesson.pages as [Page, Page, Page, Page];
    expect(fromTheApp.lesson.pages.map((each) => each.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    const byId = <T extends LessonObject>(objects: readonly LessonObject[], id: string): T => objects.find((object) => object.id === id) as T;
    const placeOf = (objects: readonly LessonObject[], id: string): [number, number] => [byId<TextObject>(objects, id).x, byId<TextObject>(objects, id).y];
    const boxOf = (objects: readonly LessonObject[], id: string): { x: number; y: number; width: number; height: number } => {
      const { x, y, width, height } = byId<ShapeObject>(objects, id);
      return { x, y, width, height };
    };
    /**
     * The box a polygon of equal sides was dragged in: it fills the box around its corners. Its left and
     * top are numbers two corners hold, already on the hundredths. Its width and height are one corner
     * taken from another, which leaves a sum's dust behind (120.00000000000006), so they are put back on
     * the hundredths the corners are on.
     */
    const draggedBox = (objects: readonly LessonObject[], id: string): { x: number; y: number; width: number; height: number } => {
      const around = boundsAround(byId<PolygonObject>(objects, id).points);
      return { x: around.left, y: around.top, width: toHundredths(around.width), height: toHundredths(around.height) };
    };
    const pointsOf = (objects: readonly LessonObject[], id: string) => byId<InkObject>(objects, id).points;
    const movedInClass = (id: string): [number, number] => byId(second.objects, id).movedInClass!;
    const drawnInClass = boxOf(inClass, 'o21');
    const leftInClass = boxOf(second.objects, 'o21');
    const kept = byId(second.objects, 'o22');
    const rowsAboveKept = second.objects.filter((object) => object.layer === 'middle' && object.z > kept.z).length;
    const dropped = [byId<TextObject>(third.objects, 'o28'), byId<ShapeObject>(third.objects, 'o29')];
    const droppedAt: [number, number] = [Math.min(...dropped.map((each) => each.x)), Math.min(...dropped.map((each) => each.y))];

    // ---- What was read back is what the pointer did ----
    // The steps below copy these numbers from the app, so a press that landed in the wrong place, or a
    // drag that went the wrong way, would be copied and agreed with. Each is held here to where this
    // test pressed and how far it dragged, which it knows without asking the app.
    //
    // To a hundredth of a point. The pointer is put at a fraction of a screen pixel and comes back
    // within a ten-thousandth of a point of where it was sent. Whatever it made or moved is then
    // saved to the nearest hundredth, which can be half a hundredth away. A new text box and a
    // drawn shape are held to being on the hundredths as well: ink and a polygon's corners are
    // held to it by the format's own tests.
    const near = (actual: number, wanted: number, what: string, within = 0.01): void => {
      expect(Math.abs(actual - wanted), `${what}: ${actual} is to be ${wanted}`).toBeLessThanOrEqual(within);
    };
    const nearAll = (actual: readonly number[], wanted: readonly number[], what: string, within?: number): void => {
      expect(actual, what).toHaveLength(wanted.length);
      wanted.forEach((each, index) => near(actual[index]!, each, `${what} [${index}]`, within));
    };
    /** What a click or a drag makes is saved on the hundredths of a point, wherever on the screen the pointer was. */
    const onTheHundredths = (numbers: readonly number[], what: string): void => {
      for (const each of numbers) expect(toHundredths(each), `${what}: ${each} is saved on the hundredths`).toBe(each);
    };
    /** A text box's corner for a click: its left edge at the click, and its first line, in the size it was typed in, centred on it. */
    const typedAt = (objects: readonly LessonObject[], id: string, clicked: [number, number], fontSize: number): void => {
      nearAll(placeOf(objects, id), [clicked[0], clicked[1] - (fontSize * TEXT_LINE_HEIGHT) / 2], `${id} was typed where the page was clicked`);
      onTheHundredths(placeOf(objects, id), `where ${id} was typed`);
    };
    /** A shape's box for a drag: a rectangle or an ellipse between the two points, a line from the first to the second. */
    const drawnAt = (objects: readonly LessonObject[], id: string, from: [number, number], to: [number, number]): void => {
      const { x, y, width, height } = boxOf(objects, id);
      const isLine = byId<ShapeObject>(objects, id).shape === 'line';
      const wanted = isLine ? [from[0], from[1], to[0] - from[0], to[1] - from[1]] : [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])];
      nearAll([x, y, width, height], wanted, `${id} was drawn where the pointer was dragged`);
      onTheHundredths([x, y, width, height], `the box ${id} was drawn in`);
    };
    /** A stroke goes through each place the pointer was taken to, in order, starting at the first and ending at the last. */
    const strokedThrough = (objects: readonly LessonObject[], id: string, ...places: Array<[number, number]>): void => {
      const points = pointsOf(objects, id);
      nearAll(points[0]!.slice(0, 2), places[0]!, `${id} starts where the pen went down`);
      nearAll(points.at(-1)!.slice(0, 2), places.at(-1)!, `${id} ends where the pen lifted`);
      let from = 0;
      for (const [x, y] of places) {
        const found = points.findIndex(([px, py], index) => index >= from && Math.abs(px - x) <= 0.01 && Math.abs(py - y) <= 0.01);
        expect(found, `${id} goes through ${x}, ${y}, after the place before it`).toBeGreaterThanOrEqual(from);
        from = found;
      }
    };
    /** A polygon of equal sides fills the box that was dragged. */
    const fittedTo = (objects: readonly LessonObject[], id: string, from: [number, number], to: [number, number]): void => {
      const { x, y, width, height } = draggedBox(objects, id);
      nearAll([x, y, width, height], [from[0], from[1], to[0] - from[0], to[1] - from[1]], `${id} fills the box that was dragged`);
    };
    /** A polygon drawn corner by corner has the corners that were pressed, and not the press that closed it. */
    const corneredAt = (objects: readonly LessonObject[], id: string, ...corners: Array<[number, number]>): void =>
      nearAll(byId<PolygonObject>(objects, id).points.flat(), corners.flat(), `${id} has the corners that were pressed`);

    // Page 1, as each thing was when new. A text box was typed in the size the controls then stood at: 18.
    typedAt(born, 'o1', [80, 90], 18);
    typedAt(born, 'o2', [80, 170], 18);
    typedAt(born, 'o3', [360, 100], 18);
    drawnAt(born, 'o4', [80, 250], [220, 300]);
    drawnAt(born, 'o5', [290, 180], [420, 260]);
    drawnAt(born, 'o6', [240, 340], [80, 310]);
    strokedThrough(born, 'o7', [80, 470], [150, 450], [240, 480], [330, 455]);
    strokedThrough(born, 'o8', [78, 91], [200, 93], [240, 92]);
    // A mouse says nothing of how hard it presses, and gets 0.5. The pen's stroke has the pressures Chrome was told.
    expect(new Set([...pointsOf(born, 'o7'), ...pointsOf(born, 'o8')].map(([, , pressure]) => pressure))).toEqual(new Set([NO_PRESSURE]));
    nearAll(pointsOf(born, 'o9').flat(), [380, 430, 0.2, 430, 455, 0.9, 480, 425, 0.6, 530, 450, 0.3], 'o9 has the places and the pressures of the pen');
    fittedTo(born, 'o12', [360, 520], [480, 612]);
    corneredAt(born, 'o13', [90, 540], [220, 565], [160, 630], [105, 610]);
    // Page 2. By now the controls stood at 14.
    typedAt(second.objects, 'o14', [80, 90], 14);
    drawnAt(second.objects, 'o15', [80, 140], [170, 185]);
    fittedTo(second.objects, 'o17', [320, 130], [400, 200]);
    drawnAt(second.objects, 'o18', [80, 240], [150, 285]);
    typedAt(second.objects, 'o19', [162, 262], 14);
    drawnAt(second.objects, 'o20', [320, 240], [390, 285]);
    // The title went as far as it was dragged with Ignore Locks on, and is locked still.
    const draggedLocked: [number, number] = [placeOf(first.objects, 'o1')[0] - placeOf(beforeTheDrag, 'o1')[0], placeOf(first.objects, 'o1')[1] - placeOf(beforeTheDrag, 'o1')[1]];
    nearAll(draggedLocked, [12, 7], 'o1 was moved, locked, as far as it was dragged');
    expect(byId(first.objects, 'o1').locked).toBe(true);
    // In class. A drag of so many screen pixels is a move of that many points at the size the page then was.
    const draggedInClass: Record<string, [number, number]> = { o14: [37, 21], o15: [29, -17], o16: [-19, 33], o17: [23, 27], o18: [31, 41], o19: [31, 41] };
    for (const [id, [across, down]] of Object.entries(draggedInClass)) {
      nearAll(movedInClass(id), [across / pixelsToThePoint, down / pixelsToThePoint], `${id} was moved in class as far as it was dragged`);
    }
    // The group's two members went together, though only one was dragged. The locked one did not go at all.
    expect(byId(second.objects, 'o20')).not.toHaveProperty('movedInClass');
    strokedThrough(second.objects, 'k1', [80, 440], [160, 420], [250, 450]);
    nearAll(pointsOf(second.objects, 'k2').flat(), [300, 440, NO_PRESSURE], 'k2 is a dot where the pen tapped');
    drawnAt(inClass, 'o21', [80, 480], [150, 520]);
    drawnAt(second.objects, 'o22', [180, 475], [250, 525]);
    drawnAt(second.objects, 'o23', [280, 520], [350, 480]);
    fittedTo(second.objects, 'o24', [380, 470], [450, 530]);
    corneredAt(second.objects, 'o25', [90, 560], [170, 570], [140, 620]);
    // The rectangle made in class was dragged too, which simply moved it.
    nearAll([leftInClass.x - drawnInClass.x, leftInClass.y - drawnInClass.y], [17 / pixelsToThePoint, 13 / pixelsToThePoint], 'o21 was moved as far as it was dragged');
    // The ellipse kept from class was dropped half-way down Middle's list of seven rows: under three of them.
    expect(kept.layer).toBe('middle');
    expect(rowsAboveKept).toBe(3);
    // Page 3. The item placed by a click is at the page's corner. The one dragged out has its middle where
    // the pointer let go: at 620, 300. Its size is read off the screen, to a sixty-fourth of a point, and
    // not from the lesson, so this is held to a twentieth.
    expect([byId<TextObject>(third.objects, 'o26'), byId<ShapeObject>(third.objects, 'o27')].map((each) => [each.x, Math.min(each.y, 0)])).toEqual([[0, 0], [0, 0]]);
    const onScreen = ['o28', 'o29'].map((id) => inTheApp.prep[2]!.boxes[id]!);
    const edges = { left: Math.min(...onScreen.map((box) => box.left)), top: Math.min(...onScreen.map((box) => box.top)), right: Math.max(...onScreen.map((box) => box.left + box.width)), bottom: Math.max(...onScreen.map((box) => box.top + box.height)) };
    nearAll([(edges.left + edges.right) / 2, (edges.top + edges.bottom) / 2], [620, 300], 'the item dragged out of the library has its middle where the pointer let go', 0.05);
    nearAll(droppedAt, [edges.left, edges.top], 'the corner the tool is given is the corner of what was dropped', 0.05);
    fittedTo(third.objects, 'o30', [700, 60], [860, 200]);
    drawnAt(onThird, 'o31', [130, 330], [310, 430]);
    // Page 4.
    typedAt(fourth.objects, 'o32', [60, 80], 14);
    typedAt(fourth.objects, 'o33', [60, 150], 14);

    // The formatting and the look the controls were left at on page 1, which the app gives whatever is made next.
    const textLeftAt = { fontSize: 14, bold: true, italic: true, align: 'right', color: RED } as const;
    const lookLeftAt = { fill: null, stroke: GREEN, strokeWidth: 2.5 };

    const steps: Step[] = [
      // Page 1, each thing as it is when new.
      { do: 'addText', at: placeOf(born, 'o1'), words: 'Exit test' },
      { do: 'addText', at: placeOf(born, 'o2'), words: 'Wraps at a width\nand is set in the middle' },
      { do: 'addText', at: placeOf(born, 'o3'), words: 'Show the note' },
      { do: 'addShape', box: boxOf(born, 'o4') },
      { do: 'addShape', shape: 'ellipse', box: boxOf(born, 'o5') },
      { do: 'addShape', shape: 'line', box: boxOf(born, 'o6') },
      { do: 'drawStroke', points: pointsOf(born, 'o7') },
      { do: 'drawStroke', tool: 'highlighter', pen: { color: HIGHLIGHTER, width: 14 }, points: pointsOf(born, 'o8') },
      { do: 'drawStroke', pen: { color: BLUE, width: 6 }, points: pointsOf(born, 'o9') },
      { do: 'addPicture', file: 'quarters.png' },
      { do: 'addPicture', file: 'ring.svg' },
      { do: 'addPolygon', sides: 6, box: draggedBox(born, 'o12') },
      { do: 'addPolygon', points: byId<PolygonObject>(born, 'o13').points },

      // Changed, as from the controls.
      { do: 'setFitsWidth', id: 'o1', fits: true },
      { do: 'restyleText', ids: ['o1'], style: { bold: true } },
      { do: 'restyleText', ids: ['o1'], style: { fontSize: 30 } },
      { do: 'restyleText', ids: ['o1'], style: { color: RED } },
      { do: 'sendToLayer', ids: ['o1'], layer: 'upper' },
      { do: 'setFrameField', id: 'o2', field: 'width', value: 170 },
      { do: 'restyleText', ids: ['o2'], style: { italic: true } },
      { do: 'restyleText', ids: ['o2'], style: { underline: true } },
      { do: 'restyleText', ids: ['o2'], style: { align: 'center' } },
      { do: 'setStartsHidden', id: 'o2', hidden: true },
      { do: 'restyleText', ids: ['o3'], style: { align: 'right' } },
      { do: 'restyleText', ids: ['o3'], style: { fontSize: 14 } },
      { do: 'setAngle', id: 'o3', angle: 12 },
      { do: 'setTapTarget', button: 'o3', target: 'o8' },
      { do: 'labelShapes', ids: ['o4'], label: 'Reveal' },
      { do: 'restyleShapes', ids: ['o4'], style: { fill: PALE_YELLOW } },
      { do: 'restyleShapes', ids: ['o4'], style: { stroke: RED } },
      { do: 'restyleShapes', ids: ['o4'], style: { strokeWidth: 3 } },
      { do: 'setTapTarget', button: 'o4', target: 'o2' },
      { do: 'restyleShapes', ids: ['o5'], style: { fill: PALE_GREEN } },
      { do: 'restyleShapes', ids: ['o5'], style: { stroke: null } },
      { do: 'setAngle', id: 'o5', angle: 30 },
      { do: 'labelShapes', ids: ['o5'], label: 'Oval' },
      { do: 'setStartsHidden', id: 'o5', hidden: true },
      { do: 'restyleShapes', ids: ['o6'], style: { stroke: PURPLE } },
      { do: 'restyleShapes', ids: ['o6'], style: { strokeWidth: 4 } },
      { do: 'flipObject', id: 'o6', across: 'vertical' },
      { do: 'sendToLayer', ids: ['o6'], layer: 'base' },
      { do: 'flipObject', id: 'o7', across: 'horizontal' },
      { do: 'setAngle', id: 'o8', angle: 8 },
      { do: 'setStartsHidden', id: 'o8', hidden: true },
      { do: 'setFrameField', id: 'o10', field: 'x', value: 440 },
      { do: 'setFrameField', id: 'o10', field: 'y', value: 180 },
      { do: 'setTapTarget', button: 'o10', target: 'o11' },
      { do: 'setFrameField', id: 'o11', field: 'x', value: 430 },
      { do: 'setFrameField', id: 'o11', field: 'y', value: 240 },
      { do: 'setFrameField', id: 'o11', field: 'width', value: 90 },
      { do: 'setAngle', id: 'o11', angle: 340 },
      { do: 'flipObject', id: 'o11', across: 'horizontal' },
      { do: 'setStartsHidden', id: 'o11', hidden: true },
      { do: 'restyleShapes', ids: ['o12'], style: { fill: PALE_PURPLE } },
      { do: 'setTapTarget', button: 'o12', target: 'o13' },
      { do: 'setTapTarget', button: 'o12', target: 'o5' },
      { do: 'restyleShapes', ids: ['o13'], style: { fill: null } },
      { do: 'restyleShapes', ids: ['o13'], style: { stroke: GREEN } },
      { do: 'restyleShapes', ids: ['o13'], style: { strokeWidth: 2.5 } },
      { do: 'setAngle', id: 'o13', angle: 45 },
      { do: 'flipObject', id: 'o13', across: 'horizontal' },
      { do: 'setStartsHidden', id: 'o13', hidden: true },
      { do: 'setLink', id: 'o2', address: 'example.com/note' },
      { do: 'setLink', id: 'o5', address: 'https://example.com/oval' },
      { do: 'setLink', id: 'o11', address: 'http://example.org/picture?of=it#here' },
      { do: 'setLink', id: 'o13', address: 'https://example.com/' },
      { do: 'groupObjects', ids: ['o5', 'o6', 'o9', 'o10', 'o12'] },
      ...['o1', 'o4', 'o7', 'o10', 'o12'].map((id): Step => ({ do: 'setLocked', ids: [id], locked: true })),
      { do: 'moveObjects', ids: ['o1'], by: draggedLocked, locks: 'ignored' },

      // Page 2, as it is prepared.
      { do: 'addText', page: 2, at: placeOf(second.objects, 'o14'), words: 'Drag me', style: textLeftAt },
      { do: 'addShape', page: 2, box: boxOf(second.objects, 'o15'), style: lookLeftAt },
      { do: 'addPicture', page: 2, file: 'quarters.png' },
      { do: 'addPolygon', page: 2, sides: 3, box: draggedBox(second.objects, 'o17'), style: lookLeftAt },
      { do: 'addShape', page: 2, box: boxOf(second.objects, 'o18'), style: lookLeftAt },
      { do: 'addText', page: 2, at: placeOf(second.objects, 'o19'), words: 'With me', style: textLeftAt },
      { do: 'addShape', page: 2, box: boxOf(second.objects, 'o20'), style: lookLeftAt },
      { do: 'setFrameField', page: 2, id: 'o16', field: 'x', value: 220 },
      { do: 'setFrameField', page: 2, id: 'o16', field: 'y', value: 140 },
      { do: 'flipObject', page: 2, id: 'o16', across: 'vertical' },
      { do: 'setJump', page: 2, id: 'o14', to: 'next' },
      { do: 'setJump', page: 2, id: 'o15', to: 'first' },
      { do: 'setJump', page: 2, id: 'o16', to: 'page', toPage: 1 },
      { do: 'setJump', page: 2, id: 'o17', to: 'back' },
      { do: 'groupObjects', page: 2, ids: ['o18', 'o19'] },
      { do: 'setLocked', page: 2, ids: ['o20'], locked: true },

      // Page 2, in class. A step moves exactly what it names, so the group's two members are both named.
      { do: 'moveInClass', page: 2, ids: ['o14'], by: movedInClass('o14') },
      { do: 'moveInClass', page: 2, ids: ['o15'], by: movedInClass('o15') },
      { do: 'moveInClass', page: 2, ids: ['o16'], by: movedInClass('o16') },
      { do: 'moveInClass', page: 2, ids: ['o17'], by: movedInClass('o17') },
      { do: 'moveInClass', page: 2, ids: ['o18', 'o19'], by: movedInClass('o18') },
      { do: 'drawStroke', page: 2, ink: 'class', pen: { color: RED, width: 1.5 }, points: pointsOf(second.objects, 'k1') },
      { do: 'drawStroke', page: 2, ink: 'class', pen: { color: GREEN, width: 3 }, points: pointsOf(second.objects, 'k2') },
      { do: 'addShape', page: 2, inClass: true, box: drawnInClass, style: lookLeftAt },
      { do: 'addShape', page: 2, inClass: true, shape: 'ellipse', box: boxOf(second.objects, 'o22'), style: lookLeftAt },
      { do: 'addShape', page: 2, inClass: true, shape: 'line', box: boxOf(second.objects, 'o23'), style: lookLeftAt },
      { do: 'addPolygon', page: 2, inClass: true, sides: 3, box: draggedBox(second.objects, 'o24'), style: lookLeftAt },
      { do: 'addPolygon', page: 2, inClass: true, points: byId<PolygonObject>(second.objects, 'o25').points, style: lookLeftAt },
      { do: 'moveInClass', page: 2, ids: ['o21'], by: [leftInClass.x - drawnInClass.x, leftInClass.y - drawnInClass.y] },
      { do: 'restackObjects', page: 2, ids: ['o22'], layer: 'middle', index: rowsAboveKept },
      { do: 'setLocked', page: 2, ids: ['o23'], locked: true },

      // Page 3, and the library.
      { do: 'addBlankPage', orientation: 'landscape', after: 2 },
      { do: 'setPageSize', page: 3, size: [960, 540] },
      { do: 'saveToLibrary', ids: ['o4', 'o2'], name: 'Reveal' },
      { do: 'placeFromLibrary', page: 3, name: 'Reveal' },
      { do: 'placeFromLibrary', page: 3, name: 'Reveal', at: droppedAt },
      { do: 'addPolygon', page: 3, sides: 3, box: draggedBox(third.objects, 'o30'), style: lookLeftAt },
      { do: 'addShape', page: 3, box: boxOf(onThird, 'o31'), style: lookLeftAt },
      { do: 'setAngle', page: 3, id: 'o31', angle: 17 },

      // Page 4. Its width is typed, and then its height.
      { do: 'addBlankPage', orientation: 'portrait', after: 3 },
      { do: 'setPageSize', page: 4, size: [500, 792] },
      { do: 'setPageSize', page: 4, size: [500, 650] },
      { do: 'addText', page: 4, at: placeOf(fourth.objects, 'o32'), words: 'A page of a size that was typed', style: textLeftAt },
      { do: 'addText', page: 4, at: placeOf(fourth.objects, 'o33'), words: 'Told not to fit its words', style: textLeftAt },
      { do: 'setFitsWidth', page: 4, id: 'o33', fits: true },
      { do: 'setFitsWidth', page: 4, id: 'o33', fits: false },
    ];

    const pdfFile = testInfo.outputPath('Exit.pdf');
    const stepsFile = testInfo.outputPath('steps.json');
    const lessonFile = testInfo.outputPath(LESSON_FILE);
    const libraryFolder = testInfo.outputPath('Library');
    writeFileSync(pdfFile, PDF);
    writeFileSync(testInfo.outputPath('quarters.png'), quartersPng());
    writeFileSync(testInfo.outputPath('ring.svg'), ringSvg());
    writeFileSync(stepsFile, JSON.stringify(steps));
    const report = JSON.parse(await op('run', stepsFile, '--pdf', pdfFile, '--out', lessonFile, '--library', libraryFolder)) as {
      steps: StepResult[];
      lesson: LessonDescription;
    };
    // Every step did something: none was passed over.
    expect(report.steps.filter((step) => step.did === null)).toEqual([]);

    // ---- The same file ----
    // To the byte: the same lesson.json, with every field of every object in the same order, and the same
    // PDF and picture files beside it, zipped the same way. Nothing is left out of the comparison, and
    // nothing is put in order or rounded first. The lesson is compared before the bytes only so that a
    // difference is reported as the field that differs.
    const fromTheTool = new Uint8Array(readFileSync(lessonFile));
    expect(readLessonFile(fromTheTool).lesson).toEqual(fromTheApp.lesson);
    expect(Buffer.from(fromTheTool).equals(Buffer.from(fromTheApp.bytes)), 'the two files are the same bytes').toBe(true);
    // So is the item each saved to its library.
    expect(Buffer.from(readFileSync(`${libraryFolder}/Reveal.op`)).equals(Buffer.from(itemFromTheApp)), 'the two items are the same bytes').toBe(true);

    // ---- One of everything ----
    expect(whatIsMissingFrom(fromTheApp.lesson)).toEqual([]);
    // A box that wraps is saved one way, however it came to wrap: the one given a width and the one
    // unticked carry no `autoWidth`, where the first used to carry it as false.
    expect(byId(fromTheApp.lesson.pages[0]!.objects, 'o2')).not.toHaveProperty('autoWidth');
    expect(byId(fourth.objects, 'o33')).not.toHaveProperty('autoWidth');
    // A new text box is half as wide as its page, or stops at its page's right edge. The first page is 612
    // across, the second 540 and the fourth 500, and o3 was typed 360 across the first.
    expect(['o1', 'o2'].map((id) => byId<TextObject>(born, id).width)).toEqual([306, 306]);
    expect(byId<TextObject>(born, 'o3').width).toBe(toHundredths(612 - byId<TextObject>(born, 'o3').x));
    expect(byId<TextObject>(second.objects, 'o14').width).toBe(270);
    expect(byId<TextObject>(fourth.objects, 'o32').width).toBe(250);
    // Two things on the list cannot be told from the lesson, since nothing in it says where an object came
    // from. The ellipse that is now on Middle was made in class, and kept:
    expect([byId(inClass, 'o22').layer, kept.layer]).toEqual(['class', 'middle']);
    // And what is on page 3 came out of the library: each placing is the item's own two objects, but for
    // their ids, their order among what is on the page, where the dragged ones were put, and which note the button shows.
    const itemObjects = readLessonFile(itemFromTheApp).lesson.pages[0]!.objects;
    const asInTheItem = (object: LessonObject, where: 'as placed' | 'wherever'): Record<string, unknown> => {
      const { id: _id, z: _z, onTap: _onTap, ...rest } = object as LessonObject & { x: number; y: number };
      return where === 'as placed' ? rest : { ...rest, x: 0, y: 0 };
    };
    expect(itemObjects.map((object) => object.type)).toEqual(['text', 'shape']);
    for (const [note, button, where] of [['o26', 'o27', 'as placed'], ['o28', 'o29', 'wherever']] as const) {
      expect([note, button].map((id) => asInTheItem(byId(third.objects, id), where)), `${note} and ${button} are the item's objects`).toEqual(
        itemObjects.map((object) => asInTheItem(object, where)),
      );
      expect(byId(third.objects, button).onTap).toEqual({ toggle: [note] });
    }

    // ---- The same boxes ----
    // The tool works its boxes out, from the lesson alone. The app's are read off the screen. Class ink is
    // drawn all together and has no box of its own. While teaching, what starts hidden is not drawn, and
    // what was moved in class is drawn as far from where it was prepared as it was moved.
    // How far apart the two may be, and why, is `drawnWithin` to say. Every side that is out is listed,
    // and not only the first.
    /** Each side of each object that is further from where the app drew it than it may be, with every box worked out moved across by `nudge`. */
    const sidesOut = (nudge: number): string[] => {
      const out: string[] = [];
      for (const mode of MODES) {
        for (const [index, described] of report.lesson.pages.entries()) {
          const drawn = inTheApp[mode][index]!.boxes;
          const expected = described.objects
            .filter((object) => !(object.type === 'ink' && object.layer === 'class'))
            .filter((object) => mode === 'prep' || !object.startsHidden);
          expect(expected.map((object) => object.id).sort(), `what is drawn on page ${index + 1} in ${mode}`).toEqual(Object.keys(drawn).sort());
          for (const object of expected) {
            const [dx, dy] = mode === 'teach' ? object.movedInClass : [0, 0];
            const box = { left: object.box!.left + dx + nudge, top: object.box!.top + dy, width: object.box!.width, height: object.box!.height };
            for (const side of SIDES) {
              const apart = Math.abs(box[side] - drawn[object.id]![side]);
              if (!(apart < drawnWithin(side, object.turned))) {
                out.push(`${object.id} ${side} on page ${index + 1} in ${mode}: worked out as ${box[side]}, drawn at ${drawn[object.id]![side]}, ${apart} apart`);
              }
            }
          }
        }
      }
      return out;
    };
    expect(sidesOut(0)).toEqual([]);
    // What is allowed is not so much that it would pass anything: with every box a twentieth of a point
    // to one side of where it is, every object's left is out, in Prep and in Teach, and nothing else is.
    const shown = (mode: Mode): number => report.lesson.pages.flatMap((each) => each.objects).filter((object) => !(object.type === 'ink' && object.layer === 'class') && (mode === 'prep' || !object.startsHidden)).length;
    const aTwentiethOut = sidesOut(0.05);
    expect(aTwentiethOut).toHaveLength(shown('prep') + shown('teach'));
    expect(aTwentiethOut.every((line) => / left on page /.test(line))).toBe(true);

    // ---- The same pictures ----
    for (const mode of MODES) {
      for (const [index, seen] of inTheApp[mode].entries()) {
        const name = `exit-page-${index + 1}-${mode}`;
        const out = testInfo.outputPath(`${name}.png`);
        await op('draw', lessonFile, '--page', String(index + 1), '--mode', mode, '--area', seen.area, '--out', out);
        expectSamePicture(testInfo, readFileSync(out), seen.png, name);
      }
    }

    // And of page 1 after its button was tapped, which the tool is told of.
    const tappedOut = testInfo.outputPath('exit-page-1-teach-tapped.png');
    await op('draw', lessonFile, '--page', '1', '--mode', 'teach', '--tap', 'o4', '--area', afterTheTap.area, '--out', tappedOut);
    expectSamePicture(testInfo, readFileSync(tappedOut), afterTheTap.png, 'exit-page-1-teach-tapped');
    // The tap is in the picture: the tool's page as teaching starts is not taken for it.
    expect(readFileSync(testInfo.outputPath('exit-page-1-teach.png'))).not.toMatchSnapshot('exit-page-1-teach-tapped.png', PICTURE);

    // ---- Saved, opened and saved again, unchanged ----
    // By the app: the file is opened from the disk and saved over itself.
    await turnTo(4);
    await setDisk(window, { open: LESSON_FILE });
    await window.keyboard.press('Meta+o');
    await expect(counter(window)).toHaveText('1 / 4');
    await expect(lessonName(window)).toHaveText(LESSON_TITLE);
    const savedAgain = await save();
    expect(Buffer.from(savedAgain.bytes).equals(Buffer.from(fromTheApp.bytes)), 'the app saves the file it opened as the same bytes').toBe(true);
    // By the tool: the file is opened, no step is run, and it is saved under its own name in another folder.
    const noSteps = testInfo.outputPath('no-steps.json');
    const again = testInfo.outputPath('again', LESSON_FILE);
    mkdirSync(testInfo.outputPath('again'));
    writeFileSync(noSteps, '[]');
    await op('run', noSteps, '--lesson', lessonFile, '--out', again);
    expect(readFileSync(again).equals(Buffer.from(fromTheTool)), 'the tool saves the file it opened as the same bytes').toBe(true);
    expect(await op('check', again)).toBe('This is a lesson this version can open.\n');
  });
});

/** What the app showed of one page: a picture of it, how big its page area was, and the box of each object drawn. */
interface Seen {
  /** How big the app's page area was, as the tool is told it: `552x1456`. */
  area: string;
  png: Buffer;
  boxes: Record<string, DrawnBox>;
}

/**
 * Draws a stroke as a pen that says how hard it presses would: through each
 * place on the page in turn, in points, at that pressure. Playwright's own
 * mouse is a mouse, so Chrome is told directly, through its debugging door.
 */
async function strokeWithAPen(window: Window, places: Array<[x: number, y: number, pressure: number]>): Promise<void> {
  const chrome = await window.context().newCDPSession(window);
  const send = async (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [atX, atY, force]: [number, number, number]): Promise<void> => {
    const [x, y] = await pointOnScreen(window, atX, atY);
    await chrome.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen', force });
  };
  await send('mousePressed', places[0]!);
  for (const place of places.slice(1)) await send('mouseMoved', place);
  await send('mouseReleased', places.at(-1)!);
  await chrome.detach();
}

/** Whether the lesson holds a field on some object of a kind, or never can, and then why not. */
type Held = 'held' | { never: string };

const INK_IS_NO_BUTTON: Held = { never: 'a stroke of ink takes no tap' };
const INK_STAYS_PUT: Held = { never: 'ink is not dragged while teaching' };
const CROP_HAS_NO_STEP: Held = { never: 'the tool has no step that crops a picture, so it could not make the same lesson' };

/**
 * Every field of every kind of object, and whether the lesson holds it. This
 * does not compile if a kind is added to the format, or a field to a kind,
 * until it is here: and then it is either in the lesson, or said never to be.
 */
const FIELDS: { [T in ObjectType]: Record<keyof Extract<KnownObject, { type: T }>, Held> } = {
  text: {
    id: 'held', type: 'held', layer: 'held', z: 'held', hidden: 'held', locked: 'held', movedInClass: 'held', group: 'held', onTap: 'held', jump: 'held', link: 'held',
    x: 'held', y: 'held', width: 'held', autoWidth: 'held', text: 'held', fontSize: 'held', bold: 'held', italic: 'held', align: 'held', color: 'held', runs: 'held', rotation: 'held',
  },
  shape: {
    id: 'held', type: 'held', layer: 'held', z: 'held', hidden: 'held', locked: 'held', movedInClass: 'held', group: 'held', onTap: 'held', jump: 'held', link: 'held',
    shape: 'held', x: 'held', y: 'held', width: 'held', height: 'held', fill: 'held', stroke: 'held', strokeWidth: 'held', label: 'held', rotation: 'held',
  },
  ink: {
    id: 'held', type: 'held', layer: 'held', z: 'held', hidden: 'held', locked: 'held', movedInClass: INK_STAYS_PUT, group: 'held', onTap: INK_IS_NO_BUTTON, jump: INK_IS_NO_BUTTON, link: INK_IS_NO_BUTTON,
    color: 'held', width: 'held', points: 'held', rotation: 'held',
  },
  image: {
    id: 'held', type: 'held', layer: 'held', z: 'held', hidden: 'held', locked: 'held', movedInClass: 'held', group: 'held', onTap: 'held', jump: 'held', link: 'held',
    x: 'held', y: 'held', width: 'held', height: 'held', asset: 'held', rotation: 'held', flipHorizontal: 'held', flipVertical: 'held', crop: CROP_HAS_NO_STEP,
  },
  polygon: {
    id: 'held', type: 'held', layer: 'held', z: 'held', hidden: 'held', locked: 'held', movedInClass: 'held', group: 'held', onTap: 'held', jump: 'held', link: 'held',
    points: 'held', fill: 'held', stroke: 'held', strokeWidth: 'held', rotation: 'held',
  },
};

/**
 * And everything a lesson file holds that is not an object: the lesson
 * itself, a page, a page's PDF background, what a tap does, and the numbers
 * of a point of ink and of a polygon's corner. This does not compile if any
 * of them gains a field, or a tap a second thing it can do, until it is here.
 */
const BESIDE_OBJECTS: {
  lesson: Record<keyof Lesson, Held>;
  page: Record<keyof Page, Held>;
  background: Record<keyof PageBackground, Held>;
  tap: Record<keyof TapAction, Held>;
  inkPoint: Record<Exclude<keyof InkPoint, keyof unknown[]>, Held>;
  corner: Record<Exclude<keyof Corner, keyof unknown[]>, Held>;
} = {
  lesson: { format: 'held', formatVersion: 'held', title: 'held', pages: 'held' },
  page: { id: 'held', size: 'held', background: 'held', objects: 'held' },
  background: { asset: 'held', pdfPage: 'held' },
  tap: { toggle: 'held' },
  // Across, down and how hard the pen pressed.
  inkPoint: { 0: 'held', 1: 'held', 2: 'held' },
  // Across and down.
  corner: { 0: 'held', 1: 'held' },
};

/**
 * What a lesson that is meant to hold one of everything does not hold, each
 * as a line that says what is missing. Empty for a lesson that holds it all:
 * every kind of object with every field it can have, what a lesson holds
 * beside its objects, every layer, every kind of shape, every way of setting
 * text, and the rest of the list at the head of this file that can be told
 * from the lesson alone. Two rows of that list cannot: that something was
 * made in class and kept, and that something came out of the library. The
 * test holds those beside its call of this.
 */
function whatIsMissingFrom(lesson: Lesson): string[] {
  const missing: string[] = [];
  const want = (held: boolean, what: string): void => {
    if (!held) missing.push(what);
  };
  const objects = lesson.pages.flatMap((page) => page.objects);
  const has = (object: LessonObject, field: string): boolean => (object as unknown as Record<string, unknown>)[field] !== undefined;

  for (const [type, fields] of Object.entries(FIELDS)) {
    const ofType = objects.filter((object) => object.type === type);
    for (const [field, held] of Object.entries(fields)) {
      if (held === 'held') want(ofType.some((object) => has(object, field)), `${type} with ${field}`);
      else want(!ofType.some((object) => has(object, field)), `${type} without ${field}, since ${held.never}`);
    }
  }
  want(objects.every((object) => isKnownObject(object)), 'only kinds of object this version knows');

  // What is held beside the objects. Each list is of fields that are all held, so each is looked for.
  const holds = (things: readonly unknown[], fields: Record<string, Held>, what: string): void => {
    for (const field of Object.keys(fields)) want(things.some((thing) => (thing as Record<string, unknown>)[field] !== undefined), `${what} with ${field}`);
  };
  holds([lesson], BESIDE_OBJECTS.lesson, 'a lesson');
  holds(lesson.pages, BESIDE_OBJECTS.page, 'a page');
  holds(lesson.pages.flatMap((page) => (page.background ? [page.background] : [])), BESIDE_OBJECTS.background, 'a PDF background');
  holds(objects.flatMap((object) => (object.onTap ? [object.onTap] : [])), BESIDE_OBJECTS.tap, 'a tap');
  holds(objects.filter(isInkObject).flatMap((object) => object.points), BESIDE_OBJECTS.inkPoint, 'a point of ink');
  holds(objects.flatMap((object) => (object.type === 'polygon' ? (object as PolygonObject).points : [])), BESIDE_OBJECTS.corner, "a polygon's corner");
  want(new Set(lesson.pages.flatMap((page) => (page.background ? [page.background.pdfPage] : []))).size > 1, 'two pages of one PDF');
  want(objects.some((object) => object.layer === 'class' && object.locked === true && !isInkObject(object)), 'something made in class and locked there');

  for (const layer of LAYERS) want(objects.some((object) => object.layer === layer), `something on the layer ${layer}`);
  for (const kind of SHAPE_KINDS) want(objects.some((object) => isShapeObject(object) && object.shape === kind), `a shape that is ${kind}`);
  for (const align of TEXT_ALIGNMENTS) want(objects.some((object) => isTextObject(object) && object.align === align), `text set ${align}`);
  for (const type of ['ink', 'shape', 'polygon']) want(objects.some((object) => object.type === type && object.layer === 'class'), `${type} made in class`);

  const texts = objects.filter(isTextObject);
  want(texts.some((object) => object.autoWidth === true), 'text that hugs its words');
  want(texts.some((object) => object.autoWidth === undefined) && texts.every((object) => object.autoWidth !== false), 'text that wraps, and none that says so with `autoWidth` false');
  for (const kind of ['rect', 'ellipse']) want(objects.some((object) => isShapeObject(object) && object.shape === kind && object.rotation !== undefined), `a turned ${kind}`);
  for (const kind of ['rect', 'ellipse']) want(objects.some((object) => isShapeObject(object) && object.shape === kind && object.label !== undefined), `a ${kind} with a label`);
  want(texts.some((object) => object.bold) && texts.some((object) => object.italic), 'bold text and italic text');
  want(texts.some((object) => object.text.includes('\n')), 'text of more than one line');
  const painted = objects.filter((object): object is ShapeObject | PolygonObject => object.type === 'shape' || object.type === 'polygon');
  want(painted.some((object) => object.fill === null) && painted.some((object) => object.fill !== null), 'a fill, and no fill');
  want(painted.some((object) => object.stroke === null) && painted.some((object) => object.stroke !== null), 'an outline, and no outline');
  want(objects.some((object) => isShapeObject(object) && object.shape === 'line' && object.width < 0), 'a line that runs to the left');
  want(objects.some((object) => isInkObject(object) && object.points.some(([, , pressure]) => pressure !== NO_PRESSURE)), "ink with a pen's pressure");
  want(objects.some((object) => isInkObject(object) && object.points.length === 1), 'a dot of ink');
  want(objects.some((object) => (object.onTap?.toggle.length ?? 0) > 1), 'a button that shows two things');
  const pictures = objects.filter((object): object is ImageObject => object.type === 'image');
  want(new Set(pictures.map((object) => object.asset)).size < pictures.length, 'one file shown by two pictures');
  want(new Set(pictures.map((object) => object.asset.split('.').pop())).size > 1, 'pictures of two types of file');

  want(lesson.pages.some((page) => page.background !== null) && lesson.pages.some((page) => page.background === null), 'a page from a PDF, and a blank page');
  want(new Set(lesson.pages.map((page) => page.size.join(' x '))).size === lesson.pages.length, 'pages each of a size of its own');
  return missing;
}
