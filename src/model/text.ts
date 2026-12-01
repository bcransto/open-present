import type { TextAlign, TextObject } from '../format';
import { KEEP_ON_PAGE } from './arrange';

/** The formatting of a text box. It applies to the whole box, not to words inside it. */
export interface TextStyle {
  fontSize: number;
  bold: boolean;
  italic: boolean;
  align: TextAlign;
  color: string;
}

export const DEFAULT_TEXT_STYLE: Readonly<TextStyle> = {
  fontSize: 18,
  bold: false,
  italic: false,
  align: 'left',
  color: '#1c2530',
};

/** The height of a line of text, as a multiple of its font size. */
export const TEXT_LINE_HEIGHT = 1.25;

export function textStyleOf(object: TextObject): TextStyle {
  const { fontSize, bold, italic, align, color } = object;
  return { fontSize, bold, italic, align, color };
}

/** Text as typed, tidied for saving: one kind of line break, and no empty lines at the end. */
export function cleanText(typed: string): string {
  return typed.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
}

/** True for text with nothing to see in it. A box left like this is discarded. */
export function isBlank(text: string): boolean {
  return text.trim() === '';
}

/**
 * The width saved for a box that hugs its words, from how wide they measure:
 * rounded up to a hundredth of a point, so that a box later told to wrap at
 * its saved width is never a hair too narrow for the words it held.
 */
export function hugWidth(measured: number): number {
  return Math.max(1, Math.ceil(measured * 100) / 100);
}

/** Keeps a box's top-left corner on the page, so it cannot be dragged out of reach. */
export function keepOnPage(
  x: number,
  y: number,
  pageSize: readonly [number, number],
): [x: number, y: number] {
  const clamp = (value: number, max: number): number => Math.min(Math.max(value, 0), Math.max(0, max));
  return [clamp(x, pageSize[0] - KEEP_ON_PAGE), clamp(y, pageSize[1] - KEEP_ON_PAGE)];
}

/**
 * Where a new text box goes for a click at `point`: its left edge at the
 * click, and its first line centred on it, the way the I-beam cursor suggests.
 */
export function placeTextBox(
  point: readonly [number, number],
  fontSize: number,
  pageSize: readonly [number, number],
): [x: number, y: number] {
  return keepOnPage(point[0], point[1] - (fontSize * TEXT_LINE_HEIGHT) / 2, pageSize);
}
