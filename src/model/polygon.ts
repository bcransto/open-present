import type { Corner } from '../format';
import { boundsAround } from './geometry';
import type { Bounds } from './geometry';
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
