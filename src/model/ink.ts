import { getStroke } from 'perfect-freehand';
import type { InkObject, InkPoint } from '../format';
import { turnedAbout } from './geometry';
import type { Bounds } from './geometry';
import { toHundredths } from './hundredths';
import { clampToPage } from './shape';

/** The colour and width that ink is drawn with: the pen's, or the highlighter's. */
export interface PenStyle {
  color: string;
  /** In points. */
  width: number;
}

export const DEFAULT_PEN: Readonly<PenStyle> = { color: '#1c2530', width: 3 };

/**
 * Who is drawing, by a name. The mouse, the trackpad and a finger are one
 * hand, `HAND`, and the app by itself knows no other. An add-on that brings
 * another way to draw gives each of its holders a name of its own, so that
 * each can keep its own colour and width.
 */
export type PenHolder = string;
export const HAND: PenHolder = 'hand';

/** The colour and width each holder draws with, with one tool. A holder not here draws with what the tool starts with. */
export type PenStyles = Readonly<Record<PenHolder, PenStyle>>;

/** The pen's preset colours. */
export const PEN_COLOURS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#1c2530', name: 'Black' },
  { value: '#c0392b', name: 'Red' },
  { value: '#0b6e8f', name: 'Blue' },
  { value: '#1e7b34', name: 'Green' },
];

/** The pen's preset widths, in points. */
export const PEN_WIDTHS: ReadonlyArray<{ value: number; name: string }> = [
  { value: 1.5, name: 'Fine' },
  { value: 3, name: 'Medium' },
  { value: 6, name: 'Thick' },
  { value: 14, name: 'Marker' },
];

/**
 * The highlighter's preset colours: see-through, for going over print, and
 * each as see-through as the rest. The first is the yellow that the pen's
 * highlighter was, when the highlighter was a colour of the pen.
 */
export const HIGHLIGHTER_COLOURS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#ffd60a80', name: 'Yellow' },
  { value: '#5fd35f80', name: 'Green' },
  { value: '#ff6fb580', name: 'Pink' },
  { value: '#4fb3ff80', name: 'Blue' },
];

/** The highlighter's preset widths, in points. The narrowest is the pen's widest, which the pen's highlighter was drawn at. */
export const HIGHLIGHTER_WIDTHS: ReadonlyArray<{ value: number; name: string }> = [
  { value: 14, name: 'Narrow' },
  { value: 20, name: 'Medium' },
  { value: 28, name: 'Wide' },
];

export const DEFAULT_HIGHLIGHTER: Readonly<PenStyle> = { color: '#ffd60a80', width: 20 };

/**
 * What draws ink. The pen and the highlighter make the same thing, a stroke
 * of ink, and differ only in the colours and widths each is offered in: a
 * lesson does not say which of them drew a stroke.
 */
export type InkTool = 'pen' | 'highlighter';

/** The colours and widths each of them is offered in, and the ones it starts with. */
export const INK_TOOLS: Readonly<Record<InkTool, { colours: typeof PEN_COLOURS; widths: typeof PEN_WIDTHS; starts: Readonly<PenStyle> }>> = {
  pen: { colours: PEN_COLOURS, widths: PEN_WIDTHS, starts: DEFAULT_PEN },
  highlighter: { colours: HIGHLIGHTER_COLOURS, widths: HIGHLIGHTER_WIDTHS, starts: DEFAULT_HIGHLIGHTER },
};

/** The colour and width each holder draws with, for each tool that draws ink: the highlighter's are kept apart from the pen's. */
export type InkStyles = Readonly<Record<InkTool, PenStyles>>;

export const DEFAULT_INK_STYLES: InkStyles = { pen: { [HAND]: DEFAULT_PEN }, highlighter: { [HAND]: DEFAULT_HIGHLIGHTER } };

/** The colour and width a holder draws with, with one of the tools. A holder that has never chosen draws with what the tool starts with. */
export function inkStyleOf(styles: InkStyles, tool: InkTool, holder: PenHolder): PenStyle {
  return styles[tool][holder] ?? INK_TOOLS[tool].starts;
}

/**
 * Why a colour and a width are not what the pen is offered in, or the
 * highlighter if it is that, in words for whoever asked for them, or `null`
 * if they are. Neither has a field to type in or a colour window: each draws
 * in its own colours and widths above, and in no others.
 *
 * Only what is given is looked at. And this is for ink being drawn: a lesson
 * that was saved with ink of another colour or width is opened, worked on
 * and saved as it is.
 */
export function penRefused(given: Readonly<Partial<Record<keyof PenStyle, unknown>>>, tool: InkTool = 'pen'): string | null {
  const { colours, widths } = INK_TOOLS[tool];
  const listed = (presets: ReadonlyArray<{ value: string | number; name: string }>): string => presets.map(({ value, name }) => `${value} (${name})`).join(', ');
  if ('color' in given && !colours.some((colour) => colour.value === given.color)) return `color must be one of the ${tool}'s colours: ${listed(colours)}.`;
  if ('width' in given && !widths.some((width) => width.value === given.width)) return `width must be one of the ${tool}'s widths: ${listed(widths)}.`;
  return null;
}

/** The pressure recorded for a mouse or a finger, which have none of their own. */
export const NO_PRESSURE = 0.5;

const round = toHundredths;

/** A point as it is stored: to a hundredth of a point, with pressure from 0 to 1. */
export function inkPoint(x: number, y: number, pressure: number): InkPoint {
  return [round(x), round(y), round(Math.min(1, Math.max(0, pressure)))];
}

/**
 * Adds a place the pen has been to a stroke that is being drawn. The place is
 * kept on the page and stored as an ink point. A pointer reports many times
 * without moving, and one point for each place is enough, so a place the same
 * as the last is left out.
 *
 * @param points the stroke so far, which is added to
 */
export function addPenPoint(
  points: InkPoint[],
  at: readonly [number, number],
  pressure: number,
  pageSize: readonly [number, number],
): void {
  const [x, y] = clampToPage(at, pageSize);
  const point = inkPoint(x, y, pressure);
  const last = points.at(-1);
  if (last && last[0] === point[0] && last[1] === point[1]) return;
  points.push(point);
}

/**
 * The outline of a stroke as SVG path data, to be filled with the stroke's
 * colour. The same points always give the same outline. A stroke is as wide as
 * `width` at the pressure a mouse gives, thinner where a pen pressed lightly
 * and wider where it pressed hard.
 */
export function inkPath(points: readonly InkPoint[], width: number): string {
  const outline = getStroke(points as InkPoint[], {
    size: width,
    thinning: 0.6,
    smoothing: 0.5,
    streamline: 0.4,
    simulatePressure: false,
    last: true,
  });
  const first = outline[0];
  if (!first) return '';

  // A smooth closed curve through the midpoints of the outline.
  const parts: Array<string | number> = ['M', round(first[0]!), round(first[1]!), 'Q'];
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length]!;
    parts.push(round(point[0]!), round(point[1]!), round((point[0]! + next[0]!) / 2), round((point[1]! + next[1]!) / 2));
  });
  parts.push('Z');
  return parts.join(' ');
}

/** The rectangle a stroke covers, allowing for its width. */
export function inkBounds(points: readonly InkPoint[], width: number): Bounds {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const left = Math.min(...xs) - width / 2;
  const top = Math.min(...ys) - width / 2;
  return { left, top, width: Math.max(...xs) + width / 2 - left, height: Math.max(...ys) + width / 2 - top };
}

/**
 * The middle of the box around a stroke's points, which is the point a
 * turned stroke is turned about. It depends only on the points, which turning
 * never changes, so it stays where it is however far round the stroke goes.
 */
export function inkMiddle(points: readonly InkPoint[]): [x: number, y: number] {
  const bounds = inkBounds(points, 0);
  return [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
}

/** How far a point is from the line between two others. */
function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + along * dx), py - (ay + along * dy));
}

type Point = readonly [number, number, ...number[]];

/** A part of the line from one point to the next, by how far along it runs: 0 at the first point and 1 at the second. */
type Span = readonly [from: number, to: number];

/** The part of a line, from `a` by `d` for each 1 along it, that is within a distance of a point. `null` if none is. */
function spanNear(a: Point, d: readonly [number, number], centre: readonly [number, number], reach: number): Span | null {
  const ox = a[0] - centre[0];
  const oy = a[1] - centre[1];
  const squared = d[0] * d[0] + d[1] * d[1];
  const half = ox * d[0] + oy * d[1];
  const inside = half * half - squared * (ox * ox + oy * oy - reach * reach);
  if (inside <= 0) return null;
  const root = Math.sqrt(inside);
  return [(-half - root) / squared, (-half + root) / squared];
}

/** The part of a line where a number that starts at `start` and grows by `step` for each 1 along it is from `least` to `most`. */
function spanBetween(start: number, step: number, least: number, most: number): Span | null {
  if (step === 0) return start >= least && start <= most ? [-Infinity, Infinity] : null;
  const one = (least - start) / step;
  const other = (most - start) / step;
  return one < other ? [one, other] : [other, one];
}

/**
 * The part of the line from `a` to `b` that is within a distance of the line
 * from `from` to `to`, or `null` if none of it is. It is one part and never
 * two: how far a point is from a straight line grows either side of where it
 * is least, all the way along another straight line.
 *
 * What is within reach of the line is what is within reach of either of its
 * ends, or between them and within reach of it to the side. Each of those is
 * one part, and together they are one part too, so it runs from where the
 * first begins to where the last ends.
 */
function spanInReach(a: Point, b: Point, from: readonly [number, number], to: readonly [number, number], reach: number): Span | null {
  const d = [b[0] - a[0], b[1] - a[1]] as const;
  const spans = [spanNear(a, d, from, reach), spanNear(a, d, to, reach)];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length > 0) {
    const ux = (to[0] - from[0]) / length;
    const uy = (to[1] - from[1]) / length;
    const ox = a[0] - from[0];
    const oy = a[1] - from[1];
    const along = spanBetween(ox * ux + oy * uy, d[0] * ux + d[1] * uy, 0, length);
    const beside = spanBetween(ox * uy - oy * ux, d[0] * uy - d[1] * ux, -reach, reach);
    if (along && beside && Math.max(along[0], beside[0]) < Math.min(along[1], beside[1])) {
      spans.push([Math.max(along[0], beside[0]), Math.min(along[1], beside[1])]);
    }
  }
  const found = spans.filter((span) => span !== null);
  if (found.length === 0) return null;
  const start = Math.max(0, Math.min(...found.map((span) => span[0])));
  const end = Math.min(1, Math.max(...found.map((span) => span[1])));
  return start < end ? [start, end] : null;
}

/** The point of a stroke that is so far along the line from one of its points to the next, as it is stored, with the pressure the pen had there. */
function pointAlong(a: InkPoint, b: InkPoint, along: number): InkPoint {
  return inkPoint(a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along, a[2] + (b[2] - a[2]) * along);
}

const samePlace = (a: InkPoint, b: InkPoint): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * How far within the eraser's reach a line of a stroke has to come before
 * the eraser takes anything of it, in points.
 *
 * A new end is cut exactly where the reach ends and then put on the
 * hundredths, which can move it, and the line to it, up to 0.0071 points
 * nearer the eraser: half a hundredth each way. Without this, a pass over
 * the same place would find the end it had just made within reach by that
 * hair and cut it back, and by a long way where the line runs nearly
 * alongside the eraser's path. A rub is many passes that overlap, so that
 * would be the usual case. With it, what a pass has left is left exactly as
 * it is by the same pass made again, for as long as the points stay where
 * they are: all through a rub, and after it for a stroke that is not turned.
 *
 * A part of a turned stroke does not stay quite where it was. When the
 * eraser lifts it is set down on the hundredths as a stroke of its own (see
 * `pieceOf`), up to 0.0071 points from where it was drawn. A new end is
 * still safe: 0.0071 and 0.0071 are less than this. But a line that was
 * left alone, within reach by a hair under this, can then be within reach
 * by up to 0.0221, and the same pass made again as a new rub cuts it where
 * the reach ends. What that takes is ink the eraser does reach as the part
 * is now drawn, and none that is further from it than that. How long a piece
 * it is depends on how nearly alongside the line runs: it is found a quarter
 * of a point at the worst, once, and nothing on the pass after. No value
 * here would prevent it, since a line can lie just under any value.
 */
const SETTLED = 0.015;

/**
 * What is left of a stroke's points once a circle has been rubbed over them
 * along the straight line it travelled: the runs of points either side of
 * what it took, in the order the stroke was drawn, and none if it took it
 * all. `null` if the circle did not touch the stroke, which is as it was.
 * This is the eraser's rule: it takes only what it touches.
 *
 * The circle takes the stroke where it touches the ink as it is drawn, which
 * is half the stroke's width either side of its points. So what is left ends
 * where a round end, as wide as the stroke, just touches the circle. The
 * stroke is taken to be as wide as a mouse draws it all the way along: a pen
 * that pressed hard drew wider, and the eraser has to come that much closer.
 *
 * The pointer is only reported now and then, so the circle is rubbed along
 * the whole line from where it was last. Checking only the places it was
 * reported would let a quick drag jump clean over a stroke.
 *
 * A new end is put on the hundredths, as every point of ink is, with the
 * pressure the pen had there. A part left with no length is not kept: it
 * would be a dot the pen never made. So a stroke is as it was, too, when
 * what is within reach is too short to move its end on the hundredths.
 *
 * An end that a pass has made stays where it is when the same pass is made
 * again: a line is left alone unless it comes further within reach than
 * putting an end on the hundredths can bring it. See `SETTLED`, which also
 * says what is different for a turned stroke once the eraser has lifted. So
 * the eraser leaves ink that it overlaps by less than that, which is 0.015 points.
 *
 * @param from where the circle's middle was last
 * @param to where it is now. Give the same point twice for a circle that has not moved.
 * @param radius the circle's radius, in points
 */
export function pointsLeft(
  points: readonly InkPoint[],
  width: number,
  from: readonly [number, number],
  to: readonly [number, number],
  radius: number,
): InkPoint[][] | null {
  const reach = width / 2 + radius;
  const [first] = points;
  if (!first) return null;
  if (isOutOfReach(points, from, to, reach)) return null;
  // A dot, however many times it was put down, is taken whole or left.
  if (points.every((point) => samePlace(point, first))) return distanceToSegment(first[0], first[1], from[0], from[1], to[0], to[1]) <= reach ? [] : null;

  const runs: InkPoint[][] = [];
  let run: InkPoint[] = [first];
  let touched = false;
  /** Ends the run under way. One with no length is dropped. */
  const endRun = (): void => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  /** Adds a point to the run under way, unless it is where the run already ends. */
  const add = (point: InkPoint): void => {
    const last = run.at(-1);
    if (!last || !samePlace(last, point)) run.push(point);
  };

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    // Taken as far as the reach goes, but only if some of it is past where an end already cut would lie.
    const taken = samePlace(a, b) || !spanInReach(a, b, from, to, reach - SETTLED) ? null : spanInReach(a, b, from, to, reach);
    if (!taken) {
      add(b);
      continue;
    }
    touched = true;
    if (taken[0] > 0) add(pointAlong(a, b, taken[0]));
    endRun();
    // What is left begins where the taking ends, which is at the line's own far point when it is taken that far: the line after it may be untouched.
    if (taken[1] < 1) add(pointAlong(a, b, taken[1]));
    add(b);
  }
  endRun();
  if (!touched) return null;
  // Rounding can leave every point where it was.
  const [only] = runs;
  const same = runs.length === 1 && only!.length === points.length && only!.every((point, index) => samePlace(point, points[index]!));
  return same ? null : runs;
}

/** True if no point of a stroke is near enough the line a circle travelled for the circle to reach it, which is quick to say and true of most strokes on a page. */
function isOutOfReach(points: readonly InkPoint[], from: readonly [number, number], to: readonly [number, number], reach: number): boolean {
  const left = Math.min(from[0], to[0]) - reach;
  const right = Math.max(from[0], to[0]) + reach;
  const top = Math.min(from[1], to[1]) - reach;
  const bottom = Math.max(from[1], to[1]) + reach;
  let allLeft = true;
  let allRight = true;
  let allAbove = true;
  let allBelow = true;
  for (const [x, y] of points) {
    allLeft &&= x < left;
    allRight &&= x > right;
    allAbove &&= y < top;
    allBelow &&= y > bottom;
  }
  return allLeft || allRight || allAbove || allBelow;
}

/**
 * What is left of a stroke of ink that is being rubbed out, once a circle
 * has been rubbed along a straight line: see `pointsLeft`. A rub is many such
 * lines one after another, so this takes what the ones before it left, and
 * gives back the very same list if this one touched none of it.
 *
 * The parts are runs of points as the stroke's own points are. A stroke that
 * is turned keeps its points where they were put down, so the circle's path
 * is turned back the same amount about the stroke's middle, and met with the
 * points there. `pieceOf` makes a part into a stroke of its own.
 *
 * @param left what is left of the stroke so far: its own points, in a list, before anything has touched it
 */
export function inkRubbed(
  stroke: InkObject,
  left: readonly InkPoint[][],
  from: readonly [number, number],
  to: readonly [number, number],
  radius: number,
): readonly InkPoint[][] {
  const rotation = stroke.rotation ?? 0;
  const middle = rotation === 0 ? null : inkMiddle(stroke.points);
  const start = middle ? turnedAbout(from, middle, -rotation) : from;
  const end = middle ? turnedAbout(to, middle, -rotation) : to;
  let touched = false;
  const parts = left.flatMap((run) => {
    const now = pointsLeft(run, stroke.width, start, end, radius);
    if (now === null) return [run];
    touched = true;
    return now;
  });
  return touched ? parts : left;
}

/**
 * The points of a stroke made from a part of another: a run of the points
 * that `inkRubbed` left of it. The new stroke is drawn where the part was.
 *
 * For a stroke that is not turned those are the very points of the part. A
 * turned stroke is turned about the middle of its own points, and a part of
 * it has a middle of its own. So the part is moved to where turning it about
 * that middle, as far as the stroke was turned, draws it where it was: by as
 * far as the stroke's turn carries the part's middle.
 *
 * It is moved by whole hundredths, so that every point stays on them and the
 * part keeps its shape exactly. It is then drawn within half a hundredth of
 * a point, each way, of where it was.
 */
export function pieceOf(stroke: InkObject, run: InkPoint[]): InkPoint[] {
  const rotation = stroke.rotation ?? 0;
  if (rotation === 0) return run;
  const middle = inkMiddle(run);
  const drawnAt = turnedAbout(middle, inkMiddle(stroke.points), rotation);
  const dx = round(drawnAt[0] - middle[0]);
  const dy = round(drawnAt[1] - middle[1]);
  return run.map(([x, y, pressure]) => [round(x + dx), round(y + dy), pressure]);
}

/** The eraser's sizes: how far from its middle it reaches, in points on the page. */
export const ERASER_SIZES: ReadonlyArray<{ value: number; name: string }> = [
  { value: 4, name: 'Small' },
  { value: 10, name: 'Medium' },
  { value: 24, name: 'Large' },
];

export const DEFAULT_ERASER = 10;

/**
 * Why a size is not one the eraser has, in words for whoever asked for it,
 * or `null` if it is. The eraser comes in the sizes above, and in no others.
 */
export function eraserRefused(size: unknown): string | null {
  if (ERASER_SIZES.some((each) => each.value === size)) return null;
  return `size must be one of the eraser’s sizes: ${ERASER_SIZES.map(({ value, name }) => `${value} (${name})`).join(', ')}.`;
}
