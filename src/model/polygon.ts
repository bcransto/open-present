import type { Corner } from '../format';
import { boundsAround, turnedAbout } from './geometry';
import type { Bounds, Point } from './geometry';
import { toHundredths } from './ink';
import { isOutlined } from './shape';
import type { Paint } from './shape';

/** A corner as it is saved: to a hundredth of a point, and never minus nothing. */
export function corner(x: number, y: number): Corner {
  return [toHundredths(x) + 0, toHundredths(y) + 0];
}

/**
 * The box around a polygon's corners: where the polygon is, without the half
 * of its outline that lies outside that, as a rectangle's own box is.
 */
export function polygonBounds(points: readonly Corner[]): Bounds {
  return boundsAround(points);
}

/** True for a polygon with nothing to see: no fill and no outline. It can still be a tap target, as a shape with neither can. */
export function isInvisiblePolygon(paint: Paint): boolean {
  return paint.fill === null && !isOutlined(paint);
}

/**
 * Where the top-left corner of the box around a polygon's corners is drawn
 * on the page: the corner itself, taken round the middle of the box by as far
 * as the polygon is turned. For one that is not turned it is the corner.
 */
function drawnCorner(box: Bounds, rotation: number): Point {
  return turnedAbout([box.left, box.top], [box.left + box.width / 2, box.top + box.height / 2], rotation);
}

/**
 * Where a polygon is and how big, as numbers a person can type: the box
 * around its corners. A turned polygon's place is where the top-left corner
 * of that box is drawn, to a hundredth of a point, as a turned rectangle's is.
 */
export function polygonFrame(points: readonly Corner[], rotation: number): { x: number; y: number; width: number; height: number } {
  const box = polygonBounds(points);
  const [x, y] = drawnCorner(box, rotation);
  return { ...placed(x, y), width: box.width, height: box.height };
}

/** A place as it is shown and saved: to a hundredth of a point. */
function placed(x: number, y: number): { x: number; y: number } {
  const [onX, onY] = corner(x, y);
  return { x: onX, y: onY };
}

/**
 * A polygon's corners once it is fitted to a box: to new values for the
 * numbers `polygonFrame` gives, all of them or only some. Each corner is as
 * far along the new box as it was along the old one, to a hundredth of a
 * point. The place is where the box's top-left corner is drawn, so a turned
 * polygon given a new size keeps that corner where it is on the page, as a
 * turned rectangle does. The middle it is turned about is the middle of
 * whatever box its corners then have, so the corners are put where that comes
 * out right.
 *
 * Given only a place it is moved, corner for corner, and nothing is scaled.
 * Given nothing that changes it, the very corners it had are given back, so
 * that whoever asked can tell there is nothing to do.
 *
 * @param smallest the least its box can be made across or down, in points. A
 *   box with no width at all, whose corners are in one line, has none to
 *   scale and keeps none, and the same for its height.
 */
export function fittedCorners(
  points: Corner[],
  rotation: number,
  to: { readonly x?: number; readonly y?: number; readonly width?: number; readonly height?: number },
  smallest: number,
): Corner[] {
  const box = polygonBounds(points);
  const shown = polygonFrame(points, rotation);
  const sized = (now: number, wanted: number | undefined): number => (wanted === undefined || now === 0 ? now : Math.max(smallest, wanted));
  const width = sized(box.width, to.width);
  const height = sized(box.height, to.height);

  if (width === box.width && height === box.height) {
    // Only a place: from the place it shows, so that the number it shows moves it nowhere.
    const dx = to.x === undefined ? 0 : toHundredths(to.x - shown.x) + 0;
    const dy = to.y === undefined ? 0 : toHundredths(to.y - shown.y) + 0;
    return dx === 0 && dy === 0 ? points : points.map(([x, y]) => corner(x + dx, y + dy));
  }

  // Its drawn corner stays exactly where it is unless a place is given too.
  const [wasX, wasY] = drawnCorner(box, rotation);
  const from: Point = [to.x ?? wasX, to.y ?? wasY];
  // The middle of the new box is half its size from that corner, along the polygon's own directions.
  const [middleX, middleY] = turnedAbout([from[0] + width / 2, from[1] + height / 2], from, rotation);
  const left = middleX - width / 2;
  const top = middleY - height / 2;
  const across = box.width === 0 ? 0 : width / box.width;
  const down = box.height === 0 ? 0 : height / box.height;
  const fitted = points.map(([x, y]) => corner(left + (x - box.left) * across, top + (y - box.top) * down));
  return fitted.every(([x, y], index) => x === points[index]![0] && y === points[index]![1]) ? points : fitted;
}
