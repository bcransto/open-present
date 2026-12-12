/**
 * How wide the hold of a resize handle is: the square around it that takes a
 * press, in screen pixels. A handle is drawn half as wide as its hold.
 */

/** The hold of a handle on an object with room for it. */
export const HANDLE_HOLD = 20;

/** The least a hold is ever made, which is as small as can still be taken hold of. */
export const SMALLEST_HANDLE_HOLD = 6;

/**
 * How wide to make the hold of each of an object's resize handles, in screen
 * pixels.
 *
 * Handles lie over the object they belong to. Round a small object, holds of
 * the usual size would meet over its middle, and it could no longer be
 * pressed itself: to be dragged, or opened for typing. So a hold is never
 * wider than the nearest handle is from the middle of them all, across or
 * down, whichever is the further. Each then reaches no more than half-way
 * from its handle to that middle, and the middle half of the object stays
 * its own, whatever kind it is.
 *
 * Across and down are the object's own, as it is turned, since its handles
 * are drawn turned with it. A line's are drawn upright, and it is given as
 * not turned.
 *
 * A text box is picked up by its words alone, which can be anywhere in it,
 * and right at a side where a handle is. Making its holds smaller would not
 * clear them: see `wordsComeFirst`.
 *
 * That stops at `SMALLEST_HANDLE_HOLD`. An object only a few pixels across
 * is covered by its handles after all, and is moved with the arrow keys.
 *
 * @param handles where each resize handle is on the page, in points
 * @param scale how many screen pixels a point is drawn as
 * @param turned how far the handles are drawn turned, in degrees clockwise
 */
export function handleHold(handles: ReadonlyArray<{ at: readonly [x: number, y: number] }>, scale: number, turned = 0): number {
  if (handles.length === 0) return HANDLE_HOLD;
  const middle = [0, 1].map((axis) => handles.reduce((sum, { at }) => sum + at[axis]!, 0) / handles.length) as [number, number];
  const [cos, sin] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)];
  const fromMiddle = ({ at }: { at: readonly [number, number] }): number => {
    const [dx, dy] = [at[0] - middle[0], at[1] - middle[1]];
    // How far across and down the object's own frame, which is the page's turned back.
    return Math.max(Math.abs(dx * cos + dy * sin), Math.abs(dy * cos - dx * sin));
  };
  const nearest = Math.min(...handles.map(fromMiddle)) * scale;
  return Math.max(SMALLEST_HANDLE_HOLD, Math.min(HANDLE_HOLD, nearest));
}

/**
 * Whether the words of a selected text box are pressed before a handle that
 * lies over them.
 *
 * A text box is dragged only by its words, and its two handles are at the
 * sides of its box, where its words begin or end. A handle's hold reaches
 * half its width into the box. Over a sentence that is no matter: the rest of
 * the words are clear, and the handle is better taken whole. Over a letter or
 * two it covers most of them, and they could not be dragged at all. So words
 * narrower on screen than two holds are laid over the handles, and a press
 * on them is the box's. The handle there is then taken by the half of it
 * that is outside the box, and the handle at the other side by all of it.
 *
 * @param width how wide the box's hold is, where its words are, in points
 * @param scale how many screen pixels a point is drawn as
 */
export function wordsComeFirst(width: number, scale: number): boolean {
  return width * scale < 2 * HANDLE_HOLD;
}
