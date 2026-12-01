import { describe, expect, it } from 'vitest';
import { MAX_BACKGROUND_PIXELS, PAGE_GUTTER, backingSize, fitPage, isPortrait } from '../../../src/view/fit';

const PORTRAIT = [612, 792] as const;
const LANDSCAPE = [792, 612] as const;

describe('isPortrait', () => {
  it('is true only for a page taller than it is wide', () => {
    expect(isPortrait(PORTRAIT)).toBe(true);
    expect(isPortrait(LANDSCAPE)).toBe(false);
    expect(isPortrait([500, 500])).toBe(false);
  });
});

describe('a portrait page', () => {
  it('fills the width and runs past the bottom of the window', () => {
    const fit = fitPage(PORTRAIT, [1000, 700], 0);
    expect(fit.mode).toBe('width');
    expect(fit.width).toBe(1000);
    expect(fit.height).toBeCloseTo((1000 * 792) / 612);
    expect(fit.height).toBeGreaterThan(700);
  });

  it('still fills the width when the window is tall enough to show it all', () => {
    const fit = fitPage(PORTRAIT, [400, 2000], 0);
    expect(fit.mode).toBe('width');
    expect(fit.width).toBe(400);
    expect(fit.height).toBeLessThan(2000);
  });

  it('keeps the gutter clear on both sides', () => {
    const fit = fitPage(PORTRAIT, [1000, 700], 20);
    expect(fit.width).toBe(960);
  });
});

describe('a landscape page', () => {
  it('fits whole in a wide window, limited by the height', () => {
    const fit = fitPage(LANDSCAPE, [2000, 700], 0);
    expect(fit.mode).toBe('page');
    expect(fit.height).toBe(700);
    expect(fit.width).toBeCloseTo((700 * 792) / 612);
    expect(fit.width).toBeLessThanOrEqual(2000);
  });

  it('fits whole in a narrow window, limited by the width', () => {
    const fit = fitPage(LANDSCAPE, [600, 900], 0);
    expect(fit.mode).toBe('page');
    expect(fit.width).toBe(600);
    expect(fit.height).toBeCloseTo((600 * 612) / 792);
    expect(fit.height).toBeLessThanOrEqual(900);
  });

  it('keeps the gutter clear on every side', () => {
    const fit = fitPage(LANDSCAPE, [2000, 700], 25);
    expect(fit.height).toBe(650);
  });
});

describe('backingSize', () => {
  it('is one canvas pixel for each screen pixel', () => {
    expect(backingSize(748, 968, 1)).toEqual([748, 968]);
    expect(backingSize(748, 968, 2)).toEqual([1496, 1936]);
  });

  it('rounds to whole pixels', () => {
    expect(backingSize(747.6, 967.5, 1.5)).toEqual([1121, 1451]);
  });

  it('draws a Letter page across a whole 4K display at full resolution', () => {
    const width = 3840;
    const height = (3840 * 792) / 612;
    expect(backingSize(width, height, 1)).toEqual([3840, Math.round(height)]);
    expect(3840 * height).toBeLessThan(MAX_BACKGROUND_PIXELS);
  });

  it('scales down, keeping its shape, when it would be too many pixels', () => {
    const [width, height] = backingSize(6000, 8000, 2, 1_000_000);
    expect(width * height).toBeLessThanOrEqual(1_000_000 * 1.01);
    expect(width / height).toBeCloseTo(6000 / 8000, 2);
  });

  it('is never less than one pixel', () => {
    expect(backingSize(0, 0, 2)).toEqual([1, 1]);
  });
});

describe('fitPage', () => {
  it('keeps the shape of the page', () => {
    for (const page of [PORTRAIT, LANDSCAPE, [300, 300] as const, [1224, 792] as const]) {
      const fit = fitPage(page, [913, 677]);
      expect(fit.width / fit.height).toBeCloseTo(page[0] / page[1]);
      expect(fit.width).toBeCloseTo(page[0] * fit.scale);
      expect(fit.height).toBeCloseTo(page[1] * fit.scale);
    }
  });

  it('uses the standard gutter unless told otherwise', () => {
    expect(fitPage(PORTRAIT, [1000, 700]).width).toBe(1000 - 2 * PAGE_GUTTER);
  });

  it('never gives a page no size, even in a window too small to hold it', () => {
    for (const page of [PORTRAIT, LANDSCAPE]) {
      const fit = fitPage(page, [0, 0]);
      expect(fit.scale).toBeGreaterThan(0);
      expect(Number.isFinite(fit.width)).toBe(true);
    }
  });
});
