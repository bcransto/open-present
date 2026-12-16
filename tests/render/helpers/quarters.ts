import type { Page } from '@playwright/test';
import type { ImageObject, Lesson } from '../../../src/format';
import { pointOnScreen } from './page';

/**
 * What the tests of pictures share: a lesson that holds some, and which of
 * the test picture's four colours, from `quartersPng`, is drawn where.
 */

/** A lesson of one blank Letter page that holds these pictures. */
export function lessonWith(objects: ImageObject[]): Lesson {
  return { format: 'openpresent', formatVersion: 2, title: 'Pictures', pages: [{ id: 'p1', size: [612, 792], background: null, objects }] };
}

export const picture = (id: string, asset: string, fields: Partial<ImageObject> = {}): ImageObject => ({
  id, type: 'image', layer: 'middle', z: Number(id.slice(1)), x: 60, y: 80, width: 200, height: 150, asset, ...fields,
});

/** The element drawn for an object, by its id. */
export const drawn = (page: Page, id: string) => page.locator(`[data-object-id="${id}"]`);

/** The four flat colours of the test picture, as its file has them: red and green above, blue and yellow below. */
const QUARTERS = { red: [192, 57, 43], green: [30, 123, 52], blue: [11, 110, 143], yellow: [242, 194, 48] } as const;

/** Which of the test picture's colours is drawn at a place on the page in view, in points, or the colour itself if it is none of them. */
export async function colourAt(page: Page, x: number, y: number): Promise<string> {
  const [left, top] = await pointOnScreen(page, x, y);
  const shot = await page.screenshot({ clip: { x: Math.round(left), y: Math.round(top), width: 1, height: 1 } });
  const [red, green, blue] = await page.evaluate(async (png) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(1, 1).getContext('2d')!;
    canvas.drawImage(bitmap, 0, 0);
    return [...canvas.getImageData(0, 0, 1, 1).data];
  }, shot.toString('base64'));
  const near = Object.entries(QUARTERS).find(([, colour]) => Math.abs(colour[0] - red!) + Math.abs(colour[1] - green!) + Math.abs(colour[2] - blue!) < 12);
  return near ? near[0] : `rgb(${red}, ${green}, ${blue})`;
}

/**
 * The colours drawn in the four quarters of a rectangle of the page in view, given in points as its
 * left, top, width and height: top-left, top-right, bottom-left, bottom-right. Each is read a quarter
 * of the way in from its corner, clear of the middle and of any handle on a corner or a side.
 */
export async function quartersDrawn(page: Page, [left, top, width, height]: readonly [number, number, number, number]): Promise<string[]> {
  const colours: string[] = [];
  for (const down of [0.25, 0.75]) for (const across of [0.25, 0.75]) colours.push(await colourAt(page, left + width * across, top + height * down));
  return colours;
}
