import type { Corner, ShapeKind } from '../format';
import { CommandError } from './command';
import { boundsAround, clampWithin, rectOf, turnedAbout } from './geometry';
import type { Bounds, Point } from './geometry';
import { saved, savedRun } from './hundredths';
import { clampToPage, isOutlined, isTooSmallToDraw, shapeFromDrag, shareWithin } from './shape';
import type { Paint } from './shape';

/** A corner as it is saved: to a hundredth of a point, and never minus nothing. */
export function corner(x: number, y: number): Corner {
  return [saved(x), saved(y)];
}

/**
 * The box around a polygon's corners: where the polygon is, without the half
 * of its outline that lies outside that, as a rectangle's own box is.
 */
export function polygonBounds(points: readonly Corner[]): Bounds {
  return boundsAround(points);
}

/** How many level lines across a polygon are looked along for a point inside it: `insidePolygon`. */
const LINES_ACROSS = 8;
/**
 * How much more, in points, one place in a polygon has to be than another to be chosen over it. Two places as
 * good as each other come out a hair apart by the sums, and which way the hair falls turns on where the
 * polygon is. With this, the first of the two is chosen wherever it is, so a polygon that is moved is taken
 * hold of by the same part of itself.
 */
const BETTER_BY = 1e-6;

/**
 * A point that is well inside a polygon whatever its shape, before it is turned: for taking hold of it by.
 *
 * The middle of the box around its corners will not do. A polygon with a hollow, such as an L or a C, has
 * none of itself there, and one whose outline runs through there has only its edge. So the polygon is
 * crossed by level lines, an eighth of its height apart. On each, the widest stretch that is inside it is
 * found, the leftmost of two as wide, and the middle of that. Of those middles, the answer is the one furthest
 * from the outline, and of two as far, the one nearer the middle of the polygon's height, the upper first. That is the middle of a square, the thick
 * part of an L, and the head of a shape with a wide head and a thin stem.
 *
 * For corners all in one line, which enclose nothing, it is the middle of the box around them.
 */
export function insidePolygon(points: readonly Corner[]): Point {
  const bounds = polygonBounds(points);
  let best: { point: Point; depth: number } | null = null;
  // The middle line first, and then those either side of it, going outward.
  for (let step = 0; step < LINES_ACROSS - 1; step++) {
    const line = LINES_ACROSS / 2 + (step % 2 === 0 ? step / 2 : -(step + 1) / 2);
    const middle = middleOfWidest(points, bounds.top + (bounds.height * line) / LINES_ACROSS);
    if (!middle) continue;
    const depth = farFromOutline(points, middle);
    if (!best || depth > best.depth + BETTER_BY) best = { point: middle, depth };
  }
  return best?.point ?? [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
}

/** The middle of the widest stretch of a level line that is inside a polygon, or `null` if the line crosses none of it. */
function middleOfWidest(points: readonly Corner[], y: number): Point | null {
  // Where each side crosses the level line. A side counts its upper end and not its lower, so a corner on the line is counted once.
  const crossings: number[] = [];
  points.forEach(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length]!;
    if (y1 <= y !== y2 <= y) crossings.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
  });
  crossings.sort((a, b) => a - b);
  // Going along the line, the polygon is entered at one crossing and left at the next.
  let widest: [from: number, to: number] | null = null;
  for (let index = 0; index + 1 < crossings.length; index += 2) {
    const [from, to] = [crossings[index]!, crossings[index + 1]!];
    if (!widest || to - from > widest[1] - widest[0] + BETTER_BY) widest = [from, to];
  }
  return widest && [(widest[0] + widest[1]) / 2, y];
}

/** How far a point is from the nearest side of a polygon. */
function farFromOutline(points: readonly Corner[], [x, y]: Point): number {
  let nearest = Infinity;
  points.forEach(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length]!;
    const [dx, dy] = [x2 - x1, y2 - y1];
    // How far along the side the nearest point of it is: at an end, for a point that is beyond it.
    const along = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(x - (x1 + along * dx), y - (y1 + along * dy)));
  });
  return nearest;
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
 * around its corners, to a hundredth of a point. A turned polygon's place is
 * where the top-left corner of that box is drawn, as a turned rectangle's is.
 */
export function polygonFrame(points: readonly Corner[], rotation: number): { x: number; y: number; width: number; height: number } {
  const box = polygonBounds(points);
  const [x, y] = drawnCorner(box, rotation);
  // Its size too: the difference of two corners on the hundredths is on them, but for the stray digits the sum leaves.
  return { ...placed(x, y), width: saved(box.width), height: saved(box.height) };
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

  // Against the size it shows, so that the numbers it shows, typed back, are nothing to do.
  if ((width === box.width || width === shown.width) && (height === box.height || height === shown.height)) {
    // Only a place: from the place it shows, so that the number it shows moves it nowhere.
    const dx = to.x === undefined ? 0 : saved(to.x - shown.x);
    const dy = to.y === undefined ? 0 : saved(to.y - shown.y);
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

/**
 * What the Shape tool can draw: one of the three kinds of shape, a polygon
 * with a chosen number of equal sides (`polygon`), or a polygon drawn corner
 * by corner (`freeform`). Both sorts of polygon are saved as the one kind of
 * object: how one was drawn is not kept.
 */
export type ShapeToDraw = ShapeKind | 'polygon' | 'freeform';

/** The number of sides a polygon is drawn with until another is chosen. */
export const DEFAULT_SIDES = 5;

/** The fewest and the most sides the Shape tool draws a regular polygon with. */
export const FEWEST_SIDES = 3;
export const MOST_SIDES = 12;

/** True if this is a number of sides a regular polygon can be drawn with: a whole number from 3 to 12. */
export function isSideCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= FEWEST_SIDES && value <= MOST_SIDES;
}

/**
 * A number of sides, held to what a regular polygon can be drawn with. Any
 * other would give corners that are no numbers, or no polygon at all, so
 * whatever works corners out from a number of sides asks here first, and is
 * refused in the words whoever asked can be shown.
 */
function sideCount(sides: unknown): number {
  if (!isSideCount(sides)) throw new CommandError(`A polygon is drawn with a whole number of sides from ${FEWEST_SIDES} to ${MOST_SIDES}.`);
  return sides;
}

/**
 * The corners of a polygon whose sides and angles are all the same, on a
 * circle of radius one about (0, 0), going the way the clock does.
 *
 * It stands on a side: its bottom is flat. So one with an odd number of
 * sides has a corner at the top, which is the first. One with an even number
 * is flat at the top too, and its first corner is the left one of that side:
 * four sides make a square and not a diamond.
 */
function unitCorners(sides: number): Point[] {
  sideCount(sides);
  const step = 360 / sides;
  const first = sides % 2 === 0 ? -step / 2 : 0;
  return Array.from({ length: sides }, (_, index) => turnedAbout([0, -1], [0, 0], first + index * step));
}

/** The box around a regular polygon on the circle of radius one. Its proportions are those of the polygon itself. */
function unitBox(sides: number): Bounds {
  return boundsAround(unitCorners(sides));
}

/**
 * The corners of a regular polygon fitted to a box, to a hundredth of a
 * point: its own box is stretched to fill this one exactly, as an ellipse is
 * a circle stretched to its box. So its sides are all the same length only in
 * a box of its own proportions, which a drag with Shift held makes.
 *
 * @param sides how many, a whole number from 3 to 12: any other is refused
 */
export function regularPolygon(sides: number, box: Bounds): Corner[] {
  const own = unitBox(sides);
  return unitCorners(sides).map(([x, y]) => corner(box.left + ((x - own.left) / own.width) * box.width, box.top + ((y - own.top) / own.height) * box.height));
}

/**
 * The box a drag makes for a regular polygon, from where it started to where
 * it has got to: the box between the two, as a rectangle's is, with both
 * kept where there is room to draw. Its edges are on the hundredths, so the
 * polygon drawn in it has them as the box around its corners.
 *
 * @param sides how many, a whole number from 3 to 12: any other is refused
 * @param constrain what holding Shift does: the box has the polygon's own
 *   proportions, so that its sides are all the same length. It is as big as
 *   the further way the drag went, as a square is, and no bigger than there
 *   is room for from where the drag started.
 * @param room what there is to draw in, which `roomToDraw` says: the part of
 *   the page that shows, or while preparing the page and the grey round it
 */
export function polygonBoxFromDrag(
  sides: number,
  start: readonly [number, number],
  end: readonly [number, number],
  constrain: boolean,
  room: Bounds,
): Bounds {
  // Asked whether or not Shift is held, so that a number of sides that is no number is never let by.
  const own = unitBox(sideCount(sides));
  const from = clampWithin(start, room);
  const to = clampWithin(end, room);
  let dx = to[0] - from[0];
  let dy = to[1] - from[1];

  if (constrain) {
    const roomAcross = dx < 0 ? from[0] - room.left : room.left + room.width - from[0];
    const roomDown = dy < 0 ? from[1] - room.top : room.top + room.height - from[1];
    const wanted = Math.max(Math.abs(dx) / own.width, Math.abs(dy) / own.height);
    const scale = Math.min(wanted, roomAcross / own.width, roomDown / own.height);
    dx = (dx < 0 ? -1 : 1) * own.width * scale;
    dy = (dy < 0 ? -1 : 1) * own.height * scale;
  }

  const [left, width] = savedRun(Math.min(from[0], from[0] + dx), Math.abs(dx));
  const [top, height] = savedRun(Math.min(from[1], from[1] + dy), Math.abs(dy));
  return { left, top, width, height };
}

/**
 * The polygon a drag draws, from where it started to where it ended: the
 * regular polygon fitted to the box the drag makes. Whatever
 * draws one from a drag asks here, the Shape tool and the step alike, so
 * that both draw the same polygon and both draw nothing for the same drags.
 *
 * `null` for a drag that draws nothing: one so short it was a click that
 * slipped, as for a shape, and one whose box has no width or no height
 * where there is room for it, which leaves no room for a polygon: its
 * corners would all be in one line, and some of them at one place.
 *
 * @param sides how many, a whole number from 3 to 12: any other is refused
 * @param constrain what holding Shift does: see `polygonBoxFromDrag`
 * @param room what there is to draw in: see `polygonBoxFromDrag`
 */
export function polygonFromDrag(
  sides: number,
  start: readonly [number, number],
  end: readonly [number, number],
  constrain: boolean,
  room: Bounds,
): Corner[] | null {
  const box = polygonBoxFromDrag(sides, start, end, constrain, room);
  const flat = box.width === 0 || box.height === 0;
  if (flat || isTooSmallToDraw({ x: box.left, y: box.top, width: box.width, height: box.height })) return null;
  return regularPolygon(sides, box);
}

/**
 * The corners a polygon is made from, given the places it was asked to have
 * them: each kept where a polygon may be and put on the hundredths, and one
 * for each place. A corner where the one before it is, is left out, and so is a last
 * one where the first is, since a polygon closes itself. Fewer than three
 * that are left make no polygon.
 *
 * What comes out is the same when it is put in again. So what is shown while
 * a polygon is drawn corner by corner, which is made with this, is what
 * adding it saves.
 *
 * @param within where a corner may be: the page, for one drawn corner by
 *   corner, or what a drag has to draw in, which `roomToDraw` says
 */
export function cornersFrom(places: ReadonlyArray<readonly [number, number]>, within: Bounds): Corner[] {
  const corners: Corner[] = [];
  const same = (a: Corner, b: Corner | undefined): boolean => b !== undefined && a[0] === b[0] && a[1] === b[1];
  for (const place of places) {
    const next = corner(...clampWithin(place, within));
    if (!same(next, corners.at(-1))) corners.push(next);
  }
  while (corners.length > 1 && same(corners.at(-1)!, corners[0])) corners.pop();
  return corners;
}

/**
 * Where the next corner of a polygon being drawn corner by corner goes, for
 * a pointer at a place: there, kept on the page and put on the hundredths.
 *
 * @param corners the corners put down so far
 * @param constrain what holding Shift does: the side from the last corner is
 *   held to the nearest multiple of 45 degrees, as a line is while it is
 *   drawn, and is as long as the pointer is far. It stops at the page's edge
 *   without leaving that line. With no corner yet there is nothing to hold it to.
 */
export function nextCorner(corners: readonly Corner[], at: readonly [number, number], constrain: boolean, pageSize: readonly [number, number]): Corner {
  const last = corners.at(-1);
  if (!constrain || !last) return corner(...clampToPage(at, pageSize));

  const { width, height } = shapeFromDrag('line', last, at, true);
  // As much of that side as is on the page: all of it, or as far as the first edge it meets.
  const onPage = shareWithin(last, [width, height], rectOf(pageSize));
  return corner(...clampToPage([last[0] + width * onPage, last[1] + height * onPage], pageSize));
}

/**
 * Which corner a press at a place finishes a polygon on, while it is being
 * drawn corner by corner, or `null` if the press is only the next corner. A
 * press on the first corner closes it. A press on the last one finishes it
 * too: that is what the second press of a double-click is. The first wins if
 * both are within reach. With fewer than three corners there is no polygon
 * to finish.
 *
 * @param corners the corners put down so far
 * @param reach how near a corner counts as on it, in points
 * @returns the corner's place among them, counting from 0
 */
export function cornerFinishedOn(corners: readonly Corner[], at: readonly [number, number], reach: number): number | null {
  if (corners.length < 3) return null;
  const near = (index: number): boolean => Math.hypot(at[0] - corners[index]![0], at[1] - corners[index]![1]) <= reach;
  if (near(0)) return 0;
  return near(corners.length - 1) ? corners.length - 1 : null;
}
