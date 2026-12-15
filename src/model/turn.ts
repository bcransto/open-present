import type { LessonObject, Page } from '../format';
import { keptOnPage } from './arrange';
import type { ObjectPatch } from './commands';
import { turnedAbout } from './geometry';
import type { Point, TextMeasurer } from './geometry';
import { toHundredths } from './hundredths';
import { angleOf, facePatchOf, middleOf, outlineOf, rotationOf, spineOf, turnPatchOf } from './kinds';

/**
 * Turning an object by its handle: the change a turn about its middle makes, how far a drag of the handle turns it, and where the handle
 * is. Nothing here knows about the screen. What a turn does to each kind of
 * object is in the table of kinds: see `turnPatchOf` and `angleOf`.
 */

/** The step a turn locks to with Shift held, in degrees. */
export const TURN_STEP = 15;

/** An amount of turn as the shortest way round: more than -180 degrees, and up to 180. */
function shortestWay(degrees: number): number {
  const within = ((degrees % 360) + 360) % 360;
  return within > 180 ? within - 360 : within;
}

/**
 * The change that turns an object by an amount about its middle, in degrees
 * clockwise. `null` for no turn at all, and for a kind of object from a newer
 * build. Its size is never changed, and its middle stays where it is, unless
 * the turn would leave it where it could not be found: an object whose
 * middle is beyond the edge of the page can be turned right off it. One
 * like that is brought back until ten points of it are on the page, or left
 * within the hundredth past the limit that rounding is allowed. What the
 * limit is differs between the edges, and `keptOnPage` says how.
 *
 * The amount is taken to a hundredth of a degree, which is what an angle is
 * saved to. So the angle a turn leaves is exactly the angle before it and the
 * amount, and the same turn can be made again from what was saved.
 */
export function turnPatch(object: LessonObject, degrees: number, page: Page, measureText: TextMeasurer): ObjectPatch | null {
  const amount = toHundredths(degrees);
  const patch = amount % 360 === 0 ? null : turnPatchOf(object, amount, page, measureText);
  return patch && keptOnPage(object, patch, page, measureText);
}

/**
 * The change that leaves an object showing an angle, in degrees clockwise, as
 * typing one does: turned about its middle to there. Any number will do: 400
 * is 40, and -30 is 330, and it is taken to a hundredth of a degree. `null`
 * for a kind of object from a newer build.
 *
 * This is not a turn by however far the angle is from the one it shows. A
 * line shows the way its ends run to a hundredth of a degree, which is not
 * exactly the way they run, so a turn by the difference would leave it a
 * hair off. Its ends are put on the angle instead.
 *
 * As with a turn by an amount, an object this would leave off the page is
 * brought back onto it, by the same rule.
 */
export function facePatch(object: LessonObject, angle: number, page: Page, measureText: TextMeasurer): ObjectPatch | null {
  const patch = facePatchOf(object, toHundredths(angle), page, measureText);
  return patch && keptOnPage(object, patch, page, measureText);
}

/**
 * How far a drag of the turning handle turns an object, in degrees
 * clockwise: the angle the pointer has gone round the object's middle, from
 * where it pressed to where it is now. It is always worked out from the
 * object as it was when the handle was pressed, so a long drag is one turn.
 *
 * @param inSteps what holding Shift does: an object that shows an angle ends
 *   at a multiple of 15 degrees, and one that shows none, as ink does, is
 *   turned by a multiple of 15
 */
export function turnDragged(object: LessonObject, from: Point, to: Point, inSteps: boolean, page: Page, measureText: TextMeasurer): number {
  const centre = middleOf(object, page, measureText);
  if (!centre) return 0;
  const direction = (point: Point): number | null => {
    const [dx, dy] = [point[0] - centre[0], point[1] - centre[1]];
    // The very middle is in no direction from itself.
    return dx === 0 && dy === 0 ? null : (Math.atan2(dy, dx) * 180) / Math.PI;
  };
  const [was, now] = [direction(from), direction(to)];
  if (was === null || now === null) return 0;
  const round = shortestWay(now - was);
  if (!inSteps) return round + 0;

  const toStep = (degrees: number): number => Math.round(degrees / TURN_STEP) * TURN_STEP;
  const angle = angleOf(object);
  return (angle === null ? toStep(round) : shortestWay(toStep(angle + round) - angle)) + 0;
}

/**
 * Where the handle an object is turned by is, on its page, in points.
 *
 * For an object with a box it is off the middle of the box's top edge,
 * straight out from it, so it turns with a turned object. For a line, which
 * has no box to speak of, it is off the middle of the line itself, at right
 * angles to it: above a line that runs from left to right. Either way it goes
 * round with the object as that is turned, and stays where it is left.
 *
 * If that is off the page it is on the other side instead, off the bottom
 * edge of a box, unless that is off the page too. `null` for a kind of object
 * from a newer build.
 *
 * @param reach how far off the edge or the line it is, in points
 */
export function turnHandleOf(object: LessonObject, page: Page, measureText: TextMeasurer, reach: number): [x: number, y: number] | null {
  const outline = outlineOf(object, page, measureText);
  if (!outline) return null;
  const [topLeft, topRight, bottomRight, bottomLeft] = outline;
  const spine = spineOf(object);
  // What it stands off, and what it stands off on the other side: for a line, the line both times.
  const [from, to] = spine ?? [topLeft, topRight];
  const [farFrom, farTo] = spine ?? [bottomLeft, bottomRight];

  // Straight out from that: to the left of the way it runs, which is up for one running right.
  const [alongX, alongY] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(alongX, alongY);
  // With no length there is no way it runs: then up, as the object's own box has it.
  const [outX, outY] = length > 0 ? [alongY / length, -alongX / length] : turnedAbout([0, -1], [0, 0], rotationOf(object));
  const off = (a: Point, b: Point, far: number): [x: number, y: number] => [
    settled((a[0] + b[0]) / 2 + outX * far),
    settled((a[1] + b[1]) / 2 + outY * far),
  ];
  const onPage = ([x, y]: Point): boolean => x >= 0 && y >= 0 && x <= page.size[0] && y <= page.size[1];

  const first = off(from, to, reach);
  const other = off(farFrom, farTo, -reach);
  return onPage(first) || !onPage(other) ? first : other;
}

/** A place for something drawn over the page, with the stray last digits the sums leave taken off. It is never saved. */
const settled = (value: number): number => Math.round(value * 1e4) / 1e4 + 0;
