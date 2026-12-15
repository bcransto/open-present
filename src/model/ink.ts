import { getStroke } from 'perfect-freehand';
import type { InkObject, InkPoint } from '../format';
import { turnedAbout } from './geometry';
import type { Bounds } from './geometry';
import { toHundredths } from './hundredths';
import { clampToPage } from './shape';

/** The colour and width the pen draws with. */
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

/** The colour and width each holder draws with. A holder not here draws with `DEFAULT_PEN`. */
export type PenStyles = Readonly<Record<PenHolder, PenStyle>>;

export const DEFAULT_PENS: PenStyles = { [HAND]: DEFAULT_PEN };

/** The pen's preset colours. The last is a highlighter: see-through, for going over print. */
export const PEN_COLOURS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#1c2530', name: 'Black' },
  { value: '#c0392b', name: 'Red' },
  { value: '#0b6e8f', name: 'Blue' },
  { value: '#1e7b34', name: 'Green' },
  { value: '#ffd60a80', name: 'Highlighter' },
];

/** The pen's preset widths, in points. */
export const PEN_WIDTHS: ReadonlyArray<{ value: number; name: string }> = [
  { value: 1.5, name: 'Fine' },
  { value: 3, name: 'Medium' },
  { value: 6, name: 'Thick' },
  { value: 14, name: 'Marker' },
];

/**
 * Why a colour and a width are not what the pen is offered in, in words for
 * whoever asked for them, or `null` if they are. The pen has no field to
 * type in and no colour window: it draws in the colours and widths above,
 * and in no others.
 *
 * Only what is given is looked at. And this is for ink being drawn: a lesson
 * that was saved with ink of another colour or width is opened, worked on
 * and saved as it is.
 */
export function penRefused(given: Readonly<Partial<Record<keyof PenStyle, unknown>>>): string | null {
  const listed = (presets: ReadonlyArray<{ value: string | number; name: string }>): string => presets.map(({ value, name }) => `${value} (${name})`).join(', ');
  if ('color' in given && !PEN_COLOURS.some((colour) => colour.value === given.color)) return `color must be one of the pen's colours: ${listed(PEN_COLOURS)}.`;
  if ('width' in given && !PEN_WIDTHS.some((width) => width.value === given.width)) return `width must be one of the pen's widths: ${listed(PEN_WIDTHS)}.`;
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

/** Which side of the line from a to b the point c is on: positive, negative, or 0 for on it. */
function side(a: Point, b: Point, c: Point): number {
  return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
}

/** How close two line segments come to each other. 0 if they cross. */
function distanceBetweenSegments(a: Point, b: Point, c: Point, d: Point): number {
  const crossing = side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
  if (crossing) return 0;
  return Math.min(
    distanceToSegment(a[0], a[1], c[0], c[1], d[0], d[1]),
    distanceToSegment(b[0], b[1], c[0], c[1], d[0], d[1]),
    distanceToSegment(c[0], c[1], a[0], a[1], b[0], b[1]),
    distanceToSegment(d[0], d[1], a[0], a[1], b[0], b[1]),
  );
}

/**
 * True if a circle touches a stroke anywhere along the straight line it
 * travelled. This is how the eraser decides which strokes it went over. The
 * pointer is only reported now and then, so checking the places it was
 * reported would let a quick drag jump clean over a stroke.
 *
 * @param from where the circle's middle was last
 * @param to where it is now. Give the same point twice for a circle that has not moved.
 * @param radius the circle's radius, in points
 */
export function strokeTouches(
  points: readonly InkPoint[],
  width: number,
  from: readonly [number, number],
  to: readonly [number, number],
  radius: number,
): boolean {
  const reach = width / 2 + radius;
  const [first] = points;
  if (!first) return false;
  if (points.length === 1) return distanceToSegment(first[0], first[1], from[0], from[1], to[0], to[1]) <= reach;
  for (let i = 1; i < points.length; i++) {
    if (distanceBetweenSegments(from, to, points[i - 1]!, points[i]!) <= reach) return true;
  }
  return false;
}

/**
 * True if a circle touches a stroke of ink as it is drawn, anywhere along
 * the straight line the circle travelled: see `strokeTouches`. A stroke that
 * is turned keeps its points where they were put down, so the circle's path
 * is turned back the same amount about the stroke's middle, and met with the
 * points there.
 */
export function inkTouched(stroke: InkObject, from: readonly [number, number], to: readonly [number, number], radius: number): boolean {
  const rotation = stroke.rotation ?? 0;
  if (rotation === 0) return strokeTouches(stroke.points, stroke.width, from, to, radius);
  const middle = inkMiddle(stroke.points);
  return strokeTouches(stroke.points, stroke.width, turnedAbout(from, middle, -rotation), turnedAbout(to, middle, -rotation), radius);
}
