import { reachOf } from '../model';
import { PAGE_GUTTER, fitPage } from './fit';
import type { Size } from './fit';

/**
 * How big the page is drawn while a lesson is prepared, and what of it is in
 * view: the sums of zooming, with nothing here that touches the screen.
 *
 * A zoom is a number of times the fitted size: 1 is the page fitted to its
 * area, as it always is while teaching. It is not a number of pixels to the
 * point, so that a window made bigger leaves the page as much bigger, and
 * 100% means the same thing in every window.
 */

/** The page fitted to its area. */
export const FITTED = 1;
export const SMALLEST_ZOOM = 0.25;
export const LARGEST_ZOOM = 8;

/** The sizes the minus and plus buttons, and their keys, step through. */
const STEPS: readonly number[] = [SMALLEST_ZOOM, 1 / 3, 0.5, 2 / 3, 0.75, FITTED, 1.25, 1.5, 2, 3, 4, 6, LARGEST_ZOOM];

/** Two zooms nearer than this are the same one: a hair for the sums a pinch leaves. */
const SAME_ZOOM = 1e-9;

/** A zoom kept within what is offered. Anything that is no number is fitted. */
export function limitZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return FITTED;
  return Math.min(Math.max(zoom, SMALLEST_ZOOM), LARGEST_ZOOM);
}

/**
 * The next size up or down from a zoom, among those the buttons offer. A
 * zoom a pinch left between two of them goes to the nearer one that way, and
 * the smallest and the largest stay where they are.
 *
 * @param way 1 for bigger, -1 for smaller
 */
export function zoomStepped(zoom: number, way: 1 | -1): number {
  const beyond = STEPS.filter((step) => (way === 1 ? step > zoom + SAME_ZOOM : step < zoom - SAME_ZOOM));
  return (way === 1 ? beyond[0] : beyond.at(-1)) ?? limitZoom(zoom);
}

/** The most one event of a pinch or a wheel is taken to have moved, either way. One notch of a mouse wheel is several times this. */
const MOST_PINCHED = 22.5;

/**
 * A zoom after a pinch on the trackpad has moved it. The browser gives a
 * pinch as a wheel turned with Control held, a little at a time: up, which
 * is less than nothing, as the fingers part. Each hundredth of that is as
 * much again of the size, so a pinch out and the same pinch back end where
 * they began. A mouse wheel turned with Control held arrives the same way, a
 * whole notch at once, and is taken for no more than a quarter.
 *
 * @param deltaY the wheel event's `deltaY`
 */
export function zoomPinched(zoom: number, deltaY: number): number {
  const moved = Math.min(Math.max(deltaY, -MOST_PINCHED), MOST_PINCHED);
  const pinched = limitZoom(zoom * Math.exp(-moved / 100));
  // What reads 100% is the page fitted, and laid out as fitted: not a page a hair off it with ground to scroll over.
  return percentOf(pinched) === percentOf(FITTED) ? FITTED : pinched;
}

/** A zoom as it is shown: a whole percent of the fitted size. */
export function percentOf(zoom: number): number {
  return Math.round(zoom * 100);
}


/** Where a page is drawn in its area, and what the area scrolls over. All in screen pixels but the scale. */
export interface Placed {
  /** Screen pixels to the point. */
  scale: number;
  /** The size of the sheet. */
  sheet: [width: number, height: number];
  /** The size of the ground the area scrolls over: the sheet and the grey round it. Never smaller than the area. */
  ground: [width: number, height: number];
  /** Where the sheet's top-left corner is on the ground. */
  at: [x: number, y: number];
}

/**
 * Where a page is drawn at a zoom.
 *
 * Fitted, it is as it has always been: a portrait page fills the width and
 * starts at the top, with its own height to scroll down, and a landscape page
 * sits whole in the middle with nothing to scroll over. Either has only its
 * gutter round it.
 *
 * Zoomed, it is that many times its fitted size, in the middle of its
 * ground, or of the area if that is bigger. The ground is everywhere an
 * object may be, which is the model's `reachOf` to say and is said nowhere
 * else, and half a page more each way, so that one at the very limit has
 * that much of itself to be seen and taken hold of by. That comes to four
 * times the page each way, which is also what the smallest zoom shows of a
 * page that fills its area when fitted: at the smallest zoom nothing is out
 * of view. A change in the area's size fits the page afresh and keeps the zoom.
 *
 * @param fitArea the size of the area the page is fitted to
 * @param area the size of the area it is laid out in, where that is not the
 *   same: room kept for scrollbars only while the page is zoomed is not room
 *   the fitted page lacks
 */
export function placePage(page: Size, fitArea: Size, zoom: number, area: Size = fitArea): Placed {
  const fit = fitPage(page, fitArea);
  const scale = fit.scale * zoom;
  const sheet: [number, number] = [fit.width * zoom, fit.height * zoom];
  if (zoom === FITTED) {
    const ground: [number, number] = fit.mode === 'width' ? [area[0], Math.max(area[1], sheet[1] + 2 * PAGE_GUTTER)] : [area[0], area[1]];
    return { scale, sheet, ground, at: [(ground[0] - sheet[0]) / 2, fit.mode === 'width' ? PAGE_GUTTER : (ground[1] - sheet[1]) / 2] };
  }
  const reach = reachOf(sheet);
  const ground: [number, number] = [Math.max(area[0], reach.width + sheet[0]), Math.max(area[1], reach.height + sheet[1])];
  return { scale, sheet, ground, at: [(ground[0] - sheet[0]) / 2, (ground[1] - sheet[1]) / 2] };
}

/**
 * How far the area is scrolled, across and down, to leave a point of the
 * page at a place in the area: as near to it as there is ground to scroll
 * over. Zooming about a point asks this of the page as it is placed
 * afterwards, with the point that was under the pointer and where the
 * pointer is, and so does anything else that is to leave the same part of
 * the page in view.
 *
 * @param point a point of the page, in points
 * @param at where in the area it is to be, in screen pixels from the area's top-left
 */
export function scrollKeeping(placed: Placed, area: Size, point: readonly [x: number, y: number], at: readonly [x: number, y: number]): [left: number, top: number] {
  const along = (axis: 0 | 1): number => {
    const wanted = placed.at[axis] + point[axis] * placed.scale - at[axis];
    return Math.min(Math.max(wanted, 0), Math.max(0, placed.ground[axis] - area[axis]));
  };
  return [along(0), along(1)];
}
