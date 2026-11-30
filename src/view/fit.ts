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
