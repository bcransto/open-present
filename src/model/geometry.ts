import type { TextObject } from '../format';

/** The rectangle an object covers on the page, in points. */
export interface Bounds {
  left: number;
  top: number;
  width: number;
  height: number;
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
