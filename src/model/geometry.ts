import type { TextObject } from '../format';

/** The rectangle an object covers on the page, in points. */
export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The rectangle between two corners, whichever of them comes first. */
export function boxBetween(a: readonly [x: number, y: number], b: readonly [x: number, y: number]): Bounds {
  return {
    left: Math.min(a[0], b[0]),
    top: Math.min(a[1], b[1]),
    width: Math.abs(a[0] - b[0]),
    height: Math.abs(a[1] - b[1]),
  };
}

/** True if two rectangles share any point at all. Meeting at an edge counts. */
export function overlaps(a: Bounds, b: Bounds): boolean {
  return a.left <= b.left + b.width && b.left <= a.left + a.width && a.top <= b.top + b.height && b.top <= a.top + a.height;
}

export type Point = readonly [x: number, y: number];

/** The rectangle of a size, from the top-left corner: a page's own, from its size. */
export function rectOf(size: readonly [width: number, height: number]): Bounds {
  return { left: 0, top: 0, width: size[0], height: size[1] };
}

/** A point kept within a rectangle: itself, or the nearest point of the rectangle's edge. */
export function clampWithin(point: Point, box: Bounds): [x: number, y: number] {
  return [Math.min(Math.max(point[0], box.left), box.left + box.width), Math.min(Math.max(point[1], box.top), box.top + box.height)];
}

/** An angle as the same way round from 0: from 0 up to but not including 360 degrees. */
export function withinATurn(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/**
 * The cosine and sine of an angle in degrees. A quarter turn and its
 * multiples come out as exactly 0 and 1, where the sums would leave them a
 * hair off, so that something turned by a quarter turn keeps whole numbers whole.
 */
function cosAndSin(degrees: number): [cos: number, sin: number] {
  const within = withinATurn(degrees);
  if (within % 90 === 0) return [[1, 0, -1, 0][within / 90]!, [0, 1, 0, -1][within / 90]!];
  const radians = (within * Math.PI) / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

/**
 * Where a point is once it is turned about another, by an angle in degrees.
 * More is clockwise as the page is seen, with y running down it.
 */
export function turnedAbout(point: Point, about: Point, degrees: number): [x: number, y: number] {
  const [cos, sin] = cosAndSin(degrees);
  const dx = point[0] - about[0];
  const dy = point[1] - about[1];
  // Adding 0 makes minus nothing nothing.
  return [about[0] + (dx * cos - dy * sin) + 0, about[1] + (dx * sin + dy * cos) + 0];
}

/**
 * The four corners of a rectangle turned about a point: its top-left corner
 * first, then the way the clock goes.
 */
export function turnedCorners(box: Bounds, degrees: number, about: Point): [Point, Point, Point, Point] {
  const at = (across: number, down: number): Point => turnedAbout([box.left + across, box.top + down], about, degrees);
  return [at(0, 0), at(box.width, 0), at(box.width, box.height), at(0, box.height)];
}

/**
 * The upright rectangle around some points. They are gone through one by one,
 * not handed to Math.min all at once, since there can be more of them than
 * fit on the stack.
 */
export function boundsAround(points: readonly (readonly [number, number, ...number[]])[]): Bounds {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return { left, top, width: right - left, height: bottom - top };
}

/**
 * True if a turned rectangle, given by its four corners in order, shares any
 * point with an upright one. Meeting at an edge or a corner counts. Two such
 * shapes are apart only if they are apart along one of their own edges'
 * directions, so those are the four directions looked along.
 */
export function cornersTouch(corners: readonly [Point, Point, Point, Point], box: Bounds): boolean {
  const boxCorners: Point[] = [
    [box.left, box.top],
    [box.left + box.width, box.top],
    [box.left + box.width, box.top + box.height],
    [box.left, box.top + box.height],
  ];
  const along: Point[] = [
    [1, 0],
    [0, 1],
    [corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]],
    [corners[3][0] - corners[0][0], corners[3][1] - corners[0][1]],
  ];
  return along.every(([x, y]) => {
    const reach = (points: readonly Point[]): [number, number] => {
      const far = points.map((point) => point[0] * x + point[1] * y);
      return [Math.min(...far), Math.max(...far)];
    };
    const [fromA, toA] = reach(corners);
    const [fromB, toB] = reach(boxCorners);
    return fromA <= toB && fromB <= toA;
  });
}

export interface Size {
  width: number;
  height: number;
}

/** How big a text box is when drawn, and where across it its words are, in points. */
export interface TextSize extends Size {
  /**
   * Where the words are across the box: how far in from its left edge they
   * begin, and how far they reach from there. It is one stretch that holds
   * every line of the box, each where the box sets it: from where the
   * leftmost line begins to where the rightmost ends. As measured, it can
   * reach a little past the box's edge, by the spaces that hang at the end
   * of a wrapped line, so the beginning can be less than nothing. A box that
   * hugs its words is all words: 0, and its width.
   */
  words: { left: number; width: number };
}

/**
 * Works out how big a text box is when drawn, and where its words are in it, in points.
 *
 * This is the one thing about an object's size that the lesson does not hold:
 * a box's height, the width of one that hugs its words, and how much of a box
 * its words take up, come from laying the text out in a font. Whatever draws the page supplies this. Everything
 * else about where objects are is worked out here in the model, with no
 * screen.
 *
 * @param pageWidth the width of the page the box is on, which a box that hugs
 *   its words never runs past
 */
export type TextMeasurer = (text: TextObject, pageWidth: number) => TextSize;
