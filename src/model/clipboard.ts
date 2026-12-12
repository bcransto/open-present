import { clipObjects, clipPage, isKnownObject } from '../format';
import type { Clip, LessonObject, Page } from '../format';
import { boundsOfAll, limitMove, measure, moveOntoPage } from './arrange';
import { asPrepared, isClassInk } from './in-class';
import { toHundredths } from './hundredths';
import type { Bounds, TextMeasurer } from './geometry';
import { footingOf, positionOf } from './kinds';

/**
 * The rules of copying objects and putting the copies on a page, for copy,
 * cut, paste and duplicate. The editing functions ask here, so that the app
 * and the command line tool keep one answer to each.
 */

/**
 * True if the object can be copied, and so cut, pasted or duplicated.
 *
 * A stroke of class ink cannot: it is never picked up one stroke at a time.
 * Nor can an object of a kind from a newer build. It cannot be seen here, and
 * it may hold links this build does not know to follow, to another object or
 * to a file in its lesson, which a copy would carry off pointing at nothing.
 *
 * A locked object can be copied: copying leaves it where it is. This is asked
 * of what is copied and again of what is pasted, since what is on the
 * clipboard may have come from anywhere.
 */
export function canBeCopied(object: LessonObject): boolean {
  return isKnownObject(object) && !isClassInk(object);
}

/**
 * The rectangle that what a clip holds covers, all together, on the clip's
 * own page: what can be pasted of it, each where it was prepared. `null`
 * if it holds nothing that can be pasted.
 *
 * It is measured on the clip's own page, where the objects were copied
 * from: a text box that hugs its words is as wide there as that page let it
 * be. Whatever puts a clip down at a place goes by this: a paste told where
 * to land, and the outline of an item being dragged out of the library.
 */
export function coveredBy(clip: Clip, measureText: TextMeasurer): Bounds | null {
  const objects = clipObjects(clip).filter(canBeCopied).map(asPrepared);
  return objects.length > 0 ? boundsOfAll(measure(objects, clipPage(clip), measureText)) : null;
}

/** How far down and to the right a copy lands from an object it would otherwise sit exactly on top of, in points. */
export const PASTE_STEP = 10;

/**
 * How far each of these objects is moved as it lands on a page, so that it
 * can be found and seen there. They are copies about to be added to the page,
 * each still where its original was.
 *
 * A copy lands where its original was. But one that would be lost beyond the
 * right or bottom edge of a smaller page is first brought back onto it, as
 * when a page is made smaller. And if any of them would then sit exactly on
 * an object of its own kind, which is how a copy lands on the page it came
 * from, they all land a step down and to the right instead, and another step
 * for as long as that is so. So a paste on another page is in the same place,
 * a paste on the same page is beside the original, and pasting again fans the
 * copies out. They step together, keeping their places among themselves, and
 * stop at the page's edge as a drag does.
 *
 * Whether one sits exactly on another goes by where each is, its `x` and `y`.
 * Keeping one on the page goes by the point a drag keeps there, which for a
 * turned object is the corner of the rectangle it covers: see `footingOf`.
 *
 * @returns for each object, in order, how far across and down to move it
 */
export function landing(page: Page, objects: readonly LessonObject[], measureText: TextMeasurer): Array<[dx: number, dy: number]> {
  const placeOf = (kind: string, x: number, y: number): string => `${kind} ${toHundredths(x)} ${toHundredths(y)}`;
  const taken = new Set<string>();
  for (const object of page.objects) {
    const position = positionOf(object);
    if (position) taken.add(placeOf(object.type, position[0], position[1]));
  }

  const landed = objects.map((object) => {
    const position = positionOf(object);
    const footing = footingOf(object, page, measureText);
    // A kind from a newer build has no place this one knows how to change.
    if (!position || !footing) return null;
    const [backX, backY] = moveOntoPage(footing, page.size);
    return {
      kind: object.type,
      back: [backX, backY] as const,
      at: [position[0] + backX, position[1] + backY] as const,
      footing: [footing[0] + backX, footing[1] + backY] as const,
    };
  });
  const placed = landed.filter((each) => each !== null);
  const inTheWay = (dx: number, dy: number): boolean => placed.some(({ kind, at }) => taken.has(placeOf(kind, at[0] + dx, at[1] + dy)));

  let [dx, dy] = [0, 0];
  for (let steps = 1; inTheWay(dx, dy); steps++) {
    const [nextX, nextY] = limitMove(
      placed.map(({ footing }) => footing),
      [steps * PASTE_STEP, steps * PASTE_STEP],
      page.size,
    );
    // At the page's edge there is nowhere further to go.
    if (nextX === dx && nextY === dy) break;
    [dx, dy] = [nextX, nextY];
  }
  return landed.map((each) => (each ? [each.back[0] + dx, each.back[1] + dy] : [0, 0]));
}
