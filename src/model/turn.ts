import type { LessonObject, Page } from '../format';
import type { ObjectPatch } from './commands';
import { turnedAbout } from './geometry';
import type { Point, TextMeasurer } from './geometry';
import { toHundredths } from './ink';
import { angleOf, middleOf, outlineOf, rotationOf, turnAboutPatch } from './kinds';

/**
 * Turning an object by its handle: the change a turn about its middle makes, how far a drag of the handle turns it, and where the handle
 * is. Nothing here knows about the screen. What a turn does to each kind of
 * object is in the table of kinds: see `turnAboutPatch` and `angleOf`.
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
 * build. Its size is never changed, and its middle stays where it is.
 *
 * The amount is taken to a hundredth of a degree, which is what an angle is
 * saved to. So the angle a turn leaves is exactly the angle before it and the
 * amount, and the same turn can be made again from what was saved.
 */
export function turnPatch(object: LessonObject, degrees: number, page: Page, measureText: TextMeasurer): ObjectPatch | null {
  const amount = toHundredths(degrees);
  if (amount % 360 === 0) return null;
  const centre = middleOf(object, page, measureText);
  return centre && turnAboutPatch(object, amount, centre);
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
 * Where the handle an object is turned by is, on its page, in points: off
 * the middle of the top edge of its own box, straight out from it, so it
 * turns with a turned object. If that is off the page it is off the middle
 * of the bottom edge instead, unless that is off the page too. `null` for a
 * kind of object from a newer build.
 *
 * @param reach how far off the edge it is, in points
 */
export function turnHandleOf(object: LessonObject, page: Page, measureText: TextMeasurer, reach: number): [x: number, y: number] | null {
  const outline = outlineOf(object, page, measureText);
  if (!outline) return null;
  const [topLeft, topRight, bottomRight, bottomLeft] = outline;
  // Which way is up for the object's own box.
  const [upX, upY] = turnedAbout([0, -1], [0, 0], rotationOf(object));
  const off = (a: Point, b: Point, far: number): [x: number, y: number] => [(a[0] + b[0]) / 2 + upX * far + 0, (a[1] + b[1]) / 2 + upY * far + 0];
  const onPage = ([x, y]: Point): boolean => x >= 0 && y >= 0 && x <= page.size[0] && y <= page.size[1];

  const above = off(topLeft, topRight, reach);
  const below = off(bottomLeft, bottomRight, -reach);
  return onPage(above) || !onPage(below) ? above : below;
}
