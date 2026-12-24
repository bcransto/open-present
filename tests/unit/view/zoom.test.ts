import { describe, expect, it } from 'vitest';
import { PAGE_GUTTER } from '../../../src/view/fit';
import { FITTED, LARGEST_ZOOM, SMALLEST_ZOOM, limitZoom, percentOf, placePage, scrollKeeping, zoomPinched, zoomStepped } from '../../../src/view/zoom';

const LANDSCAPE = [792, 612] as const;
const PORTRAIT = [612, 792] as const;

describe('limitZoom', () => {
  it('runs from a quarter of the fitted size to eight times it', () => {
    expect(SMALLEST_ZOOM).toBe(0.25);
    expect(LARGEST_ZOOM).toBe(8);
    expect(limitZoom(0.1)).toBe(0.25);
    expect(limitZoom(20)).toBe(8);
    expect(limitZoom(1.7)).toBe(1.7);
  });

  it('takes anything that is no size at all for fitted', () => {
    expect(limitZoom(Number.NaN)).toBe(FITTED);
    expect(limitZoom(Infinity)).toBe(FITTED);
  });
});

describe('zoomStepped', () => {
  it('steps up and down through the sizes the buttons offer, by way of fitted', () => {
    const up: number[] = [];
    for (let zoom = SMALLEST_ZOOM; zoom < LARGEST_ZOOM; zoom = zoomStepped(zoom, 1)) up.push(percentOf(zoom));
    expect(up).toEqual([25, 33, 50, 67, 75, 100, 125, 150, 200, 300, 400, 600]);
    expect(zoomStepped(1.25, -1)).toBe(FITTED);
    expect(zoomStepped(0.75, 1)).toBe(FITTED);
  });

  it('stops at the smallest and the largest', () => {
    expect(zoomStepped(SMALLEST_ZOOM, -1)).toBe(SMALLEST_ZOOM);
    expect(zoomStepped(LARGEST_ZOOM, 1)).toBe(LARGEST_ZOOM);
  });

  it('goes from a size a pinch left to the next one the buttons offer, either way', () => {
    expect(zoomStepped(1.1, 1)).toBe(1.25);
    expect(zoomStepped(1.1, -1)).toBe(1);
    expect(zoomStepped(0.26, -1)).toBe(0.25);
    expect(zoomStepped(7, 1)).toBe(8);
  });

  it('does not stay on a size for being a hair off it', () => {
    expect(zoomStepped(1.5 + 1e-12, 1)).toBe(2);
    expect(zoomStepped(1.5 - 1e-12, -1)).toBe(1.25);
  });
});

describe('zoomPinched', () => {
  it('grows as the fingers part, which the browser gives as a move up, and shrinks as they close', () => {
    expect(zoomPinched(1, -10)).toBeCloseTo(Math.exp(0.1), 10);
    expect(zoomPinched(1, 10)).toBeCloseTo(Math.exp(-0.1), 10);
    expect(zoomPinched(2, 0)).toBe(2);
  });

  it('undoes itself: as far out and back is where it began', () => {
    expect(zoomPinched(zoomPinched(1.3, -7), 7)).toBeCloseTo(1.3, 10);
  });

  it('takes one notch of a mouse wheel for no more than a quarter', () => {
    expect(zoomPinched(1, -120)).toBeCloseTo(1.25, 2);
    expect(zoomPinched(1, 120)).toBeCloseTo(0.8, 2);
  });

  it('stays within the limits', () => {
    expect(zoomPinched(7.9, -20)).toBe(LARGEST_ZOOM);
    expect(zoomPinched(0.26, 20)).toBe(SMALLEST_ZOOM);
  });
});

describe('percentOf', () => {
  it('is the size as a whole percent of the fitted size', () => {
    expect(percentOf(1)).toBe(100);
    expect(percentOf(1 / 3)).toBe(33);
    expect(percentOf(2 / 3)).toBe(67);
    expect(percentOf(1.004)).toBe(100);
  });
});

describe('placePage, fitted', () => {
  it('puts a landscape page whole in the middle of its area, with nothing to scroll over', () => {
    const placed = placePage(LANDSCAPE, [1000, 700], FITTED);
    // The height decides: 668 of the 700 are left by the gutters.
    expect(placed.scale).toBeCloseTo(668 / 612, 10);
    expect(placed.sheet[1]).toBeCloseTo(668, 10);
    expect(placed.ground).toEqual([1000, 700]);
    expect(placed.at[0]).toBeCloseTo((1000 - placed.sheet[0]) / 2, 10);
    expect(placed.at[1]).toBeCloseTo(PAGE_GUTTER, 10);
  });

  it('fits a portrait page to the width, from the top, with its own height and the gutters to scroll over', () => {
    const placed = placePage(PORTRAIT, [644, 500], FITTED);
    expect(placed.scale).toBe(1);
    expect(placed.sheet).toEqual([612, 792]);
    expect(placed.at).toEqual([PAGE_GUTTER, PAGE_GUTTER]);
    expect(placed.ground).toEqual([644, 792 + 2 * PAGE_GUTTER]);
  });

  it('is fitted afresh to an area that has changed size', () => {
    expect(placePage(PORTRAIT, [1256, 500], FITTED).scale).toBe(2);
  });
});

describe('placePage, zoomed', () => {
  it('draws the page as many times its fitted size as the zoom', () => {
    const placed = placePage(PORTRAIT, [644, 500], 2);
    expect(placed.scale).toBe(2);
    expect(placed.sheet).toEqual([1224, 1584]);
  });

  it('keeps the zoom when the area changes size: the page is as many times the new fitted size', () => {
    expect(placePage(PORTRAIT, [1256, 500], 1.5).scale).toBe(3);
  });

  it('puts the page in the middle of ground four times its size each way, which is everywhere an object can be seen', () => {
    const placed = placePage(PORTRAIT, [644, 500], 2);
    expect(placed.ground).toEqual([4896, 6336]);
    expect(placed.at).toEqual([1836, 2376]);
  });

  it('gives it the whole area when that is bigger, with the page in the middle of it', () => {
    const placed = placePage(PORTRAIT, [644, 900], SMALLEST_ZOOM);
    expect(placed.sheet).toEqual([153, 198]);
    expect(placed.ground).toEqual([644, 900]);
    expect(placed.at).toEqual([245.5, 351]);
  });

  it('is fitted by one area and laid out in another, where scrollbars take room only while it is zoomed', () => {
    const placed = placePage(LANDSCAPE, [1000, 700], SMALLEST_ZOOM, [985, 685]);
    expect(placed.scale).toBeCloseTo((668 / 612) * 0.25, 10);
    expect(placed.ground).toEqual([985, 685]);
    expect(placed.at[1]).toBeCloseTo((685 - 167) / 2, 10);
  });
});

describe('scrollKeeping', () => {
  const area = [644, 500] as const;

  it('is the scroll that leaves a point of the page at a place in the area', () => {
    const placed = placePage(PORTRAIT, area, 2);
    // The page's middle, at the middle of the area.
    expect(scrollKeeping(placed, area, [306, 396], [322, 250])).toEqual([1836 + 612 - 322, 2376 + 792 - 250]);
    // The page's corner, at the area's.
    expect(scrollKeeping(placed, area, [0, 0], [0, 0])).toEqual([1836, 2376]);
  });

  it('zooms about a point: what was under the pointer is under it still', () => {
    const before = placePage(PORTRAIT, area, 2);
    const after = placePage(PORTRAIT, area, 3);
    const pointer = [100, 400] as const;
    const scrolled = [2000, 3000] as const;
    // The point of the page under the pointer before.
    const point = [(scrolled[0] + pointer[0] - before.at[0]) / before.scale, (scrolled[1] + pointer[1] - before.at[1]) / before.scale] as const;
    const [left, top] = scrollKeeping(after, area, point, pointer);
    expect((left + pointer[0] - after.at[0]) / after.scale).toBeCloseTo(point[0], 10);
    expect((top + pointer[1] - after.at[1]) / after.scale).toBeCloseTo(point[1], 10);
  });

  it('goes no further than there is ground to scroll over', () => {
    const placed = placePage(PORTRAIT, area, 2);
    expect(scrollKeeping(placed, area, [-5000, -5000], [0, 0])).toEqual([0, 0]);
    expect(scrollKeeping(placed, area, [5000, 5000], [0, 0])).toEqual([4896 - 644, 6336 - 500]);
  });

  it('is no scroll at all where the ground is no bigger than the area', () => {
    const placed = placePage(LANDSCAPE, [1000, 700], FITTED);
    expect(scrollKeeping(placed, [1000, 700], [700, 600], [10, 10])).toEqual([0, 0]);
  });
});

describe('a pinch that ends at what reads 100%', () => {
  it('is the page fitted, so that 100% is never a page laid out as zoomed', () => {
    expect(zoomPinched(1.02, 1.6)).toBe(FITTED);
    expect(zoomPinched(0.98, -1.7)).toBe(FITTED);
    expect(zoomPinched(FITTED, -0.3)).toBe(FITTED);
    expect(zoomPinched(FITTED, 0.4)).toBe(FITTED);
  });

  it('is not, a hair further either way', () => {
    expect(zoomPinched(FITTED, -0.6)).toBeGreaterThan(1.005);
    expect(zoomPinched(FITTED, 0.6)).toBeLessThan(0.995);
  });
});
