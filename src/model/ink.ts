import { getStroke } from 'perfect-freehand';
import { isInkObject, isShapeObject, isTextObject } from '../format';
import type { InkPoint, LessonObject } from '../format';
import type { Bounds } from './arrange';
import type { ObjectPatch } from './commands';

/** The colour and width the pen draws with. */
export interface PenStyle {
  color: string;
  /** In points. */
  width: number;
}

export const DEFAULT_PEN: Readonly<PenStyle> = { color: '#1c2530', width: 3 };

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

/** The pressure recorded for a mouse or a finger, which have none of their own. */
export const NO_PRESSURE = 0.5;

const round = (value: number): number => Math.round(value * 100) / 100;

/** A point as it is stored: to a hundredth of a point, with pressure from 0 to 1. */
export function inkPoint(x: number, y: number, pressure: number): InkPoint {
  return [round(x), round(y), round(Math.min(1, Math.max(0, pressure)))];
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
 * Where an object is, as the point a drag moves: a text box's or shape's own
 * x and y, or the top-left of a stroke of ink. `null` for a kind of object
 * that has no place this build knows how to change.
 */
export function positionOf(object: LessonObject): [x: number, y: number] | null {
  if (isTextObject(object) || isShapeObject(object)) return [object.x, object.y];
  if (isInkObject(object)) {
    const bounds = inkBounds(object.points, 0);
    return [bounds.left, bounds.top];
  }
  return null;
}

/** The change that moves an object by an amount, or `null` if it cannot be moved. */
export function movePatch(object: LessonObject, dx: number, dy: number): ObjectPatch | null {
  if (isTextObject(object) || isShapeObject(object)) return { x: round(object.x + dx), y: round(object.y + dy) };
  if (isInkObject(object)) {
    return { points: object.points.map(([x, y, pressure]) => inkPoint(x + dx, y + dy, pressure)) };
  }
  return null;
}
