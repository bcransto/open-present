import type { TextObject } from '../format';
import type { Bounds, TextSize } from './geometry';

/** The height of a line of text, as a multiple of its font size. */
export const TEXT_LINE_HEIGHT = 1.25;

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
 * It is never narrower than one line of the box is deep, unless the box
 * itself is. A single letter is a few points across, which is too little to
 * hit with a finger or a pen at the classroom panel, and a text box that is a
 * button is tapped only here. So a short word is held by about a square. It
 * is made wider the way the box sets its lines: to the right of words set to
 * the left, to the left of words set to the right, and both ways about words
 * set in the middle, and never past the box's edge. It is in points, like
 * the rest, so what a press takes and what a selection box takes are the
 * same at any size the page is shown.
 *
 * @param size the box as it was measured, with where its words are across it
 */
export function textHold(text: Pick<TextObject, 'x' | 'y' | 'fontSize' | 'align'>, size: TextSize): Bounds {
  const within = (across: number, most = size.width): number => Math.min(Math.max(across, 0), most);
  let from = within(size.words.left);
  let width = within(size.words.left + size.words.width) - from;

  const least = Math.min(size.width, text.fontSize * TEXT_LINE_HEIGHT);
  if (width < least) {
    const more = least - width;
    const back = text.align === 'left' ? 0 : text.align === 'center' ? more / 2 : more;
    from = within(from - back, size.width - least);
    width = least;
  }
  return { left: text.x + from, top: text.y, width, height: size.height };
}
