import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { setDisk, writeDiskFile } from './disk';

/**
 * What the render tests share: where things are on the screen, and the few
 * moves nearly every test makes. A helper that only one test file needs stays
 * in that file.
 */

/** The sheet of paper. */
export const sheet = (page: Page): Locator => page.locator('.op-page');
/** The area the page sits in, which scrolls. */
export const viewport = (page: Page): Locator => page.locator('.op-viewport');
/** "2 / 3": the page in view and how many there are. */
export const counter = (page: Page): Locator => page.getByRole('status');
/** The lesson's name in the top bar. */
export const lessonName = (page: Page): Locator => page.locator('header .name');

export type ModeName = 'Prep' | 'Teach';
export const modeButton = (page: Page, name: ModeName): Locator =>
  page.getByRole('group', { name: 'Mode' }).getByRole('button', { name });

export async function teach(page: Page): Promise<void> {
  await modeButton(page, 'Teach').click();
  await expect(viewport(page)).toHaveAttribute('data-mode', 'teach');
}

export async function prep(page: Page): Promise<void> {
  await modeButton(page, 'Prep').click();
  await expect(viewport(page)).toHaveAttribute('data-mode', 'prep');
}

/**
 * Opens a lesson file through the app's own Open command. The stand-in disk
 * must be in place first: call `fakeDisk` before the page is loaded.
 *
 * @param name the file's name without `.op`, which is also what the top bar should then show
 */
export async function openLessonFile(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  await writeDiskFile(page, `${name}.op`, bytes);
  await setDisk(page, { open: `${name}.op` });
  await page.keyboard.press('Meta+o');
  await expect(lessonName(page)).toHaveText(name);
}

/** Turns to a page of the lesson in view, counting from 1, and waits for it to be drawn. */
export async function turnToPage(page: Page, number: number, total: number): Promise<void> {
  for (let turn = 1; turn < number; turn++) await page.keyboard.press('ArrowRight');
  await expect(counter(page)).toHaveText(`${number} / ${total}`);
}

/** The layers panel, and one of its rows by the object's name. */
export const layers = (page: Page): Locator => page.getByRole('complementary', { name: 'Layers' });
export const layerRow = (page: Page, name: string): Locator =>
  layers(page).locator('.row').filter({ has: page.locator('.name', { hasText: name }) });

/** Selects objects by their rows in the layers panel: the first by a click, the rest by Command and a click, which adds one row. */
export async function selectRows(page: Page, ...names: string[]): Promise<void> {
  await layerRow(page, names[0]!).locator('.pick').click();
  for (const name of names.slice(1)) await layerRow(page, name).locator('.pick').click({ modifiers: ['Meta'] });
}

/** Clicks the page at a point, in screen pixels from the sheet's top-left. */
export async function clickPage(page: Page, x: number, y: number, modifiers?: Array<'Shift'>): Promise<void> {
  await sheet(page).click({ position: { x, y }, modifiers });
}

/**
 * Presses at the first point, moves through the rest and lets go: a drag with
 * two points, a pen stroke with more. Points are in screen pixels from the
 * sheet's top-left.
 */
export async function stroke(page: Page, ...points: Array<[number, number]>): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  const [first, ...rest] = points;
  await page.mouse.move(box.x + first![0], box.y + first![1]);
  await page.mouse.down();
  for (const [x, y] of rest) await page.mouse.move(box.x + x, box.y + y, { steps: 4 });
  await page.mouse.up();
}

/** Types a new text box at a point on the page, and goes back to Select with it selected. */
export async function addText(page: Page, x: number, y: number, words: string): Promise<void> {
  await page.keyboard.press('t');
  await clickPage(page, x, y);
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
  await expect(page.locator('.op-text-editor')).toHaveCount(0);
  await page.keyboard.press('Escape');
}

/**
 * The part of a text box that takes a press: where its words are. The rest of
 * its box is passed through, so a press meant for a text box goes here, and
 * not to the middle of the box, which can be empty.
 */
export const wordsOf = (textBox: Locator): Locator => textBox.locator('.op-text-hold');

/**
 * Ticks Fit Width to Text for the one text box that is selected, so that it
 * hugs its words, as a label does. A new box wraps at half its page until then.
 */
export async function fitToText(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Arrange' }).getByLabel('Fit width to text').check();
}

/** Starts a new lesson from a PDF, as choosing one in the File menu does. */
export async function importPdf(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  await page.locator('input[type="file"][aria-label="PDF to start a new lesson from"]').setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
}

/**
 * Presses the key the browser copies, cuts or pastes with: Command on a Mac,
 * Control on the Linux machines that also run these tests. The app does not
 * look at the key. It acts on the clipboard event the browser raises for it.
 */
export const clipboardKey = (page: Page, key: 'c' | 'x' | 'v'): Promise<void> => page.keyboard.press(`ControlOrMeta+${key}`);

export const undoButton = (page: Page): Locator => page.getByRole('button', { name: 'Undo' });
export const redoButton = (page: Page): Locator => page.getByRole('button', { name: 'Redo' });

/** A button in the strip of tools, by its name: "Select", "Pen" and so on. */
export const toolButton = (page: Page, name: string): Locator =>
  page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name, exact: true });

/** Waits until a tool is the one in use. */
export async function expectTool(page: Page, name: string): Promise<void> {
  await expect(toolButton(page, name)).toHaveAttribute('aria-pressed', 'true');
  await expect(viewport(page)).toHaveAttribute('data-tool', name.toLowerCase());
}

export type LayerTitle = 'Class' | 'Upper' | 'Middle' | 'Base';
/** One layer's part of the layers panel. */
export const layerGroup = (page: Page, name: LayerTitle): Locator =>
  layers(page).getByRole('region', { name: `${name} layer` });

/** The names of the rows in a layer, top first. */
export async function rowsIn(page: Page, name: LayerTitle): Promise<string[]> {
  return layerGroup(page, name).locator('.row .name').allTextContents();
}

/**
 * Drags on the page between two points, in screen pixels from the sheet's
 * top-left, by way of the point halfway.
 *
 * @param options.shift hold Shift from just after the press
 * @param options.release `false` leaves the button held down at the end
 * @param options.command hold Command from before the press, so that an object dragged is pulled into
 *   line with nothing and is left exactly as far as the pointer went
 */
export async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  options: { shift?: boolean; release?: boolean; command?: boolean } = {},
): Promise<void> {
  const box = (await sheet(page).boundingBox())!;
  if (options.command) await page.keyboard.down('Meta');
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  if (options.shift) await page.keyboard.down('Shift');
  await page.mouse.move(box.x + (from[0] + to[0]) / 2, box.y + (from[1] + to[1]) / 2, { steps: 3 });
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 3 });
  if (options.release !== false) await page.mouse.up();
  if (options.shift && options.release !== false) await page.keyboard.up('Shift');
  if (options.command && options.release !== false) await page.keyboard.up('Meta');
}

/** Where an element is on screen, relative to the sheet's top-left. */
export async function placeOf(page: Page, locator: Locator) {
  const origin = (await sheet(page).boundingBox())!;
  const box = (await locator.boundingBox())!;
  const x = box.x - origin.x;
  const y = box.y - origin.y;
  return { x, y, left: x, top: y, right: x + box.width, bottom: y + box.height, width: box.width, height: box.height };
}

/** One of the kinds of thing the Shape tool draws, in the Shape controls. */
export const shapeKindButton = (page: Page, name: 'Rectangle' | 'Ellipse' | 'Line' | 'Polygon' | 'Freeform'): Locator =>
  page.getByRole('region', { name: 'Shape' }).getByRole('button', { name });

/** A colour or a width to pick, by the name of the group it is in and its own. */
export const swatch = (page: Page, group: 'Fill' | 'Outline' | 'Pen color' | 'Pen width' | 'Highlighter color' | 'Highlighter width' | 'Eraser size', name: string): Locator =>
  page.getByRole('group', { name: group }).getByRole('button', { name, exact: true });

/** Types a value into a field of the controls and applies it with Enter. */
export async function setField(field: Locator, value: string): Promise<void> {
  await field.fill(value);
  await field.press('Enter');
}

/** Drags a row in the layers panel to just above or below another row, or into the middle of a layer's list. */
export async function dragRow(page: Page, name: string, target: Locator, where: 'above' | 'below' | 'into'): Promise<void> {
  const from = (await layerRow(page, name).locator('.pick').boundingBox())!;
  const to = (await target.boundingBox())!;
  const y = where === 'above' ? to.y + 3 : where === 'below' ? to.y + to.height - 3 : to.y + to.height / 2;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, (from.y + y) / 2, { steps: 3 });
  await page.mouse.move(to.x + 40, y, { steps: 3 });
  await page.mouse.up();
}

/**
 * Waits until the page's PDF background is drawn at the size the sheet is
 * now. After the sheet changes size, as it does on the way into Teach, the
 * app keeps the old drawing up, stretched, until a sharp one is ready. A
 * picture taken before then is of the stretched one.
 */
export async function expectSharpBackground(page: Page): Promise<void> {
  const pixelsOff = (): Promise<number | null> =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('canvas.op-background');
      const paper = document.querySelector<HTMLElement>('.op-page');
      if (!canvas || !paper) return null;
      return canvas.width - Math.round(paper.getBoundingClientRect().width * window.devicePixelRatio);
    });
  await expect.poll(pixelsOff, 'the background is drawn at the size of the sheet').toBe(0);
}

/** A point on screen, from a place on the page in view in points. */
export async function pointOnScreen(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = (await sheet(page).boundingBox())!;
  const scale = await page.locator('.op-surface').evaluate((surface) => surface.getBoundingClientRect().width / (surface as HTMLElement).offsetWidth);
  return [box.x + x * scale, box.y + y * scale];
}

/**
 * Presses at one place on the page and drags through the others, all in
 * points, by way of the point halfway to each.
 *
 * @param options.shift hold Shift from before the press
 * @param options.release `false` leaves the button held down at the end
 * @param options.command hold Command from before the press, so that an object dragged is pulled into
 *   line with nothing and is left exactly as far as the pointer went. With `release: false` it is
 *   still held at the end, for the caller to let go
 */
export async function dragOnPage(
  page: Page,
  points: Array<[number, number]>,
  options: { shift?: boolean; release?: boolean; command?: boolean } = {},
): Promise<void> {
  if (options.shift) await page.keyboard.down('Shift');
  if (options.command) await page.keyboard.down('Meta');
  let last = points[0]!;
  await page.mouse.move(...(await pointOnScreen(page, ...last)));
  await page.mouse.down();
  for (const next of points.slice(1)) {
    await page.mouse.move(...(await pointOnScreen(page, (last[0] + next[0]) / 2, (last[1] + next[1]) / 2)), { steps: 3 });
    await page.mouse.move(...(await pointOnScreen(page, ...next)), { steps: 3 });
    last = next;
  }
  if (options.release !== false) await page.mouse.up();
  if (options.shift) await page.keyboard.up('Shift');
  if (options.command && options.release !== false) await page.keyboard.up('Meta');
}

/** The ids of the objects drawn as selected, in order of their ids. */
export const selectedIds = (page: Page): Promise<string[]> =>
  page.locator('.op-object.is-selected').evaluateAll((elements) => elements.map((element) => (element as HTMLElement).dataset.objectId!).sort());

/** How far down the page area has been scrolled, in screen pixels. */
export const scrolledTo = (page: Page): Promise<number> => viewport(page).evaluate((element) => element.scrollTop);

/**
 * Waits until this many pictures on the page in view have their files drawn.
 * A picture's file is read and drawn a moment after the picture is placed.
 */
export async function picturesDrawn(page: Page, count: number): Promise<void> {
  const loaded = (): Promise<number> =>
    page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.op-image img')].filter((img) => img.complete && img.naturalWidth > 0).length);
  await expect.poll(loaded, 'every picture is drawn').toBe(count);
}

/** What a browser calls each type of picture file the tests add, by its extension. */
const PICTURE_MEDIA_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };

/** Adds a picture to the page in view, as choosing its file with the Add Picture button does. */
export async function addPictureFile(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  const mimeType = PICTURE_MEDIA_TYPES[name.slice(name.lastIndexOf('.') + 1)] ?? 'application/octet-stream';
  await page.locator('input[type="file"][aria-label="Picture to add to the page"]').setInputFiles({ name, mimeType, buffer: Buffer.from(bytes) });
}

/**
 * Drops a file on the app at a point on screen, as dragging it in from Finder
 * and letting go there does: the file is carried over the point, then dropped.
 *
 * A made-up drag cannot show the pointer the app asks for on the way over, so
 * that is not checked here.
 *
 * @returns whether the app dealt with the drop itself. If it did not, Chrome would open the file in place of the app.
 */
export async function dropFile(page: Page, at: [x: number, y: number], name: string, type: string, bytes: Uint8Array): Promise<boolean> {
  return page.evaluate(
    ([[x, y], fileName, fileType, data]) => {
      const carried = new DataTransfer();
      carried.items.add(new File([new Uint8Array(data)], fileName, { type: fileType }));
      const under = document.elementFromPoint(x, y)!;
      const event = (kind: string): DragEvent => new DragEvent(kind, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: carried });
      const over = event('dragover');
      under.dispatchEvent(over);
      const drop = event('drop');
      under.dispatchEvent(drop);
      return over.defaultPrevented && drop.defaultPrevented;
    },
    [at, name, type, Array.from(bytes)] as const,
  );
}

/** Everything drawn on the page from the lesson. */
export const objects = (page: Page): Locator => page.locator('.op-object[data-object-id]');

/** The handles on what is selected. */
export const handles = (page: Page): Locator => page.locator('.op-overlay .op-handle');

/** One handle on what is selected, by its name: `top-left`, `right`. */
export const handle = (page: Page, name: string): Locator => page.locator(`.op-overlay .op-handle[data-handle="${name}"]`);

/** The Ignore Locks button. */
export const ignoreLocks = (page: Page): Locator => page.getByRole('button', { name: 'Ignore Locks', exact: true });

/** The Arrange controls. */
export const arrange = (page: Page): Locator => page.getByRole('region', { name: 'Arrange' });

/** What is drawn for an object, by its id. */
export const element = (page: Page, id: string): Locator => page.locator(`[data-object-id="${id}"]`);

/** What the top bar says of the lesson beside its name: Edited, Read-only, or nothing. */
export const lessonState = (page: Page) => page.locator('header .state');

/** The text boxes on the page, not counting one that is being typed in. */
export const boxes = (page: Page) => page.locator('.op-text:not(.op-text-editor)');

/** Clicks at a place on the page, in points. */
export async function clickAt(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(...(await pointOnScreen(page, x, y)));
}

/** Strokes of class ink, not counting one that is being drawn. */
export const classInk = (page: Page) => page.locator('.op-class-ink path:not(.op-ink-drawing)');

/** The text box that is being typed in. */
export const editor = (page: Page) => page.locator('.op-text-editor');

/** The Library panel. */
export const library = (page: Page): Locator => page.getByRole('complementary', { name: 'Library' });

/** Shapes saved on the page, not counting one that is being drawn. */
export const shapes = (page: Page) => page.locator('.op-shape:not(.op-shape-preview)');

/** What an object can be chosen to do when it is tapped while teaching, as the Action panel words the choice. */
export type TapChoice = 'Do nothing' | 'Show or hide objects' | 'Go to a page' | 'Open a web link';

/** The Action panel's choice of what the selected object does when tapped while teaching. */
export const tapChoice = (page: Page): Locator => page.getByRole('region', { name: 'Action' }).getByLabel('When tapped while teaching');

/** Chooses what the selected object does when tapped while teaching. Choosing what it does already changes nothing. */
export async function whenTapped(page: Page, does: TapChoice): Promise<void> {
  await tapChoice(page).selectOption({ label: does });
}
