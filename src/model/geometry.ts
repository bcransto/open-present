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

export interface Size {
  width: number;
  height: number;
}

/**
 * Works out how big a text box is when drawn, in points.
 *
 * This is the one thing about an object's size that the lesson does not hold:
 * a box's height, and the width of one that hugs its words, come from laying
 * the text out in a font. Whatever draws the page supplies this. Everything
 * else about where objects are is worked out here in the model, with no
 * screen.
 *
 * @param pageWidth the width of the page the box is on, which a box that hugs
 *   its words never runs past
 */
export type TextMeasurer = (text: TextObject, pageWidth: number) => Size;
