import type { TextObject } from '../format';
import type { Bounds, TextSize } from './geometry';

/**
 * The part of a text box that it is picked up by: where its words are. A
 * text box is as wide as it was made and mostly empty, so a press on it, and
 * a box dragged on the page to select with, take it only here. The table of
 * kinds gives this as a text box's hold, and nothing else says where one is.
 *
 * It is one rectangle round all the box's lines, where the box sets them, and
 * as deep as the box. It is always inside the box: what was measured can
 * reach a little past the box's edge, by the spaces that hang at the end of a
 * wrapped line, and those are left out.
 *
 * @param size the box as it was measured, with where its words are across it
 */
export function textHold(text: Pick<TextObject, 'x' | 'y'>, size: TextSize): Bounds {
  const within = (across: number): number => Math.min(Math.max(across, 0), size.width);
  const from = within(size.words.left);
  const to = within(size.words.left + size.words.width);
  return { left: text.x + from, top: text.y, width: to - from, height: size.height };
}
