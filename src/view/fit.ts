/** A width and a height. Pages are in PDF points, the window in CSS pixels. */
export type Size = readonly [width: number, height: number];

/** The space kept clear around the page, in CSS pixels. */
export const PAGE_GUTTER = 16;

export interface Fit {
  /**
   * `width`: the page fills the available width and scrolls vertically.
   * `page`: the whole page is visible at once.
   */
  mode: 'width' | 'page';
  /** CSS pixels per PDF point. */
  scale: number;
  /** The page's size on screen, in CSS pixels. */
  width: number;
  height: number;
}

/**
 * The most pixels a page background may hold. A Letter page across the full
 * width of a 4K display is about 19 million.
 */
export const MAX_BACKGROUND_PIXELS = 40_000_000;

/**
 * How many pixels to the inch a page background is drawn with for paper. A
 * printer has no pixels of the screen's to match, so this is chosen: enough
 * that the small print of a worksheet is sharp on paper, and little enough
 * that a lesson of sixty pages is made ready in seconds and not minutes.
 */
export const PAPER_PIXELS_PER_INCH = 150;

/**
 * The size, in device pixels, to draw a page background at so that it is sharp:
 * one canvas pixel for each screen pixel. If that would be more than
 * `maxPixels`, it is scaled down, keeping its shape.
 *
 * @param width the page's width on screen, in CSS pixels
 * @param height the page's height on screen, in CSS pixels
 * @param pixelRatio device pixels per CSS pixel: 2 on a Retina display
 */
export function backingSize(
  width: number,
  height: number,
  pixelRatio: number,
  maxPixels = MAX_BACKGROUND_PIXELS,
): [width: number, height: number] {
  const fullWidth = width * pixelRatio;
  const fullHeight = height * pixelRatio;
  const shrink = Math.min(1, Math.sqrt(maxPixels / (fullWidth * fullHeight)));
  return [Math.max(1, Math.round(fullWidth * shrink)), Math.max(1, Math.round(fullHeight * shrink))];
}

/** A page taller than it is wide. A square page counts as landscape. */
export function isPortrait(page: Size): boolean {
  return page[1] > page[0];
}

/**
 * How a page sits in the space it is given: a portrait page fits the width and
 * scrolls, a landscape page fits whole.
 */
export function fitPage(page: Size, viewport: Size, gutter = PAGE_GUTTER): Fit {
  const [pageWidth, pageHeight] = page;
  const availableWidth = Math.max(1, viewport[0] - 2 * gutter);
  const availableHeight = Math.max(1, viewport[1] - 2 * gutter);

  const mode = isPortrait(page) ? 'width' : 'page';
  const scale =
    mode === 'width'
      ? availableWidth / pageWidth
      : Math.min(availableWidth / pageWidth, availableHeight / pageHeight);

  return { mode, scale, width: pageWidth * scale, height: pageHeight * scale };
}
