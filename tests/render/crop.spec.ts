import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { addAsset, writeLessonFile } from '../../src/format';
import type { AssetMap, ImageObject } from '../../src/format';
import { quartersPng, ringSvg } from '../helpers/picture-files';
import { fakeDisk } from './helpers/disk';
import { openLessonFile, picturesDrawn, placeOf, teach } from './helpers/page';
import { colourAt, drawn, lessonWith, picture, quartersDrawn } from './helpers/quarters';

/**
 * Cropping a picture: how a cropped one is drawn, and the handles that crop
 * one. What a crop does to a picture's numbers is the model's, and is held to
 * its rules by `tests/unit/model/crop.test.ts`.
 */

/** Opens a lesson of these pictures of the four quarters, `o1` and on. */
async function openWith(page: Page, ...pictures: Array<Partial<ImageObject>>): Promise<void> {
  const assets: AssetMap = new Map();
  const png = await addAsset(assets, quartersPng(), 'png');
  await openLessonFile(page, 'Pictures', writeLessonFile({ lesson: lessonWith(pictures.map((fields, index) => picture(`o${index + 1}`, png, fields))), assets }));
  await picturesDrawn(page, pictures.length);
}

test.beforeEach(async ({ page }) => {
  await fakeDisk(page);
  await page.goto('./');
});

test.describe('a cropped picture', () => {
  // The part from a quarter to three quarters of the way across, and from the top to half-way down: half red, half green.
  const crop = { x: 0.25, y: 0, width: 0.5, height: 0.5 };
  const box = [200, 100, 120, 80] as const;
  const at = { x: 200, y: 100, width: 120, height: 80, crop };

  test('shows its part of the file in its box, and nothing outside it, in Prep and in Teach', async ({ page }) => {
    await openWith(page, at);
    const shown = async (): Promise<void> => {
      expect(await quartersDrawn(page, box)).toEqual(['red', 'green', 'red', 'green']);
      // Red and green meet in the middle of the box, as they do in the middle of the file, seen a pixel of the file to each side of it.
      expect([await colourAt(page, 253, 140), await colourAt(page, 267, 140)]).toEqual(['red', 'green']);
      // Right to the edge of the box, and no further.
      expect([await colourAt(page, 203, 103), await colourAt(page, 317, 177)]).toEqual(['red', 'green']);
      for (const [x, y] of [[196, 140], [324, 140], [260, 96], [260, 184]] as const) expect(await colourAt(page, x, y), `${x}, ${y}`).toBe('rgb(255, 255, 255)');
    };
    await shown();
    await teach(page);
    await shown();
  });

  test('is cropped first, then mirrored in its box, then turned', async ({ page }) => {
    // The right half of the file: green over yellow.
    const right = { x: 0.5, y: 0, width: 0.5, height: 1 };
    await openWith(
      page,
      { x: 60, y: 100, width: 120, height: 80, crop, flipHorizontal: true },
      { x: 300, y: 100, width: 80, height: 120, crop: right, flipVertical: true },
      // On its side, a quarter turn about its corner at 420, 300: the box's top is down its right side on the page.
      { x: 420, y: 300, width: 80, height: 120, crop: right, rotation: 90 },
    );
    expect(await quartersDrawn(page, [60, 100, 120, 80])).toEqual(['green', 'red', 'green', 'red']);
    expect(await quartersDrawn(page, [300, 100, 80, 120])).toEqual(['yellow', 'yellow', 'green', 'green']);
    expect(await quartersDrawn(page, [300, 300, 120, 80])).toEqual(['yellow', 'green', 'yellow', 'green']);
  });

  test('is pressed where it shows and not where it was cropped away', async ({ page }) => {
    await openWith(page, at);
    const whole = await placeOf(page, drawn(page, 'o1').locator('img'));
    const shows = await placeOf(page, drawn(page, 'o1'));
    expect(whole.width / shows.width).toBeCloseTo(2, 2);
    const under = (x: number, y: number): Promise<boolean> =>
      page.locator('.op-page').evaluate((sheet, [dx, dy]) => {
        const origin = sheet.getBoundingClientRect();
        return document.elementFromPoint(origin.left + dx!, origin.top + dy!)?.closest('[data-object-id="o1"]') !== null;
      }, [x, y]);
    expect(await under(shows.left + 5, shows.top + 5)).toBe(true);
    expect(await under(shows.left - 5, shows.top + 5)).toBe(false);
    expect(await under(shows.left + 5, shows.bottom + 5)).toBe(false);
  });

  test('that is an SVG is the part of the box the whole of it is drawn in, with its own proportions kept there', async ({ page }) => {
    const assets: AssetMap = new Map();
    const ring = await addAsset(assets, ringSvg(), 'svg');
    // The whole would be 360 by 80, with the card 120 across in the middle of it. The middle third is the card alone.
    const lesson = lessonWith([picture('o1', ring, { x: 200, y: 100, width: 120, height: 80, crop: { x: 1 / 3, y: 0, width: 1 / 3, height: 1 } })]);
    await openLessonFile(page, 'Pictures', writeLessonFile({ lesson, assets }));
    await picturesDrawn(page, 1);
    // The bar runs from 14 to 106 of its 120 points, and the card is pale beside it.
    expect(await colourAt(page, 218, 140)).toBe('red');
    expect(await colourAt(page, 302, 140)).toBe('red');
    expect(await colourAt(page, 206, 140)).toBe('rgb(253, 240, 196)');
    expect(await colourAt(page, 314, 140)).toBe('rgb(253, 240, 196)');
  });
});
