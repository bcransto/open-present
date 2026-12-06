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
 * wider than the nearest handle is from the middle of them all. Each then
 * reaches no more than half-way from its handle to that middle, and the
 * middle half of the object stays its own, whatever kind it is and however
 * it is turned.
 *
 * That stops at `SMALLEST_HANDLE_HOLD`. An object only a few pixels across
 * is covered by its handles after all, and is moved with the arrow keys.
 *
 * @param handles where each resize handle is on the page, in points
 * @param scale how many screen pixels a point is drawn as
 */
export function handleHold(handles: ReadonlyArray<{ at: readonly [x: number, y: number] }>, scale: number): number {
  if (handles.length === 0) return HANDLE_HOLD;
  const middle = [0, 1].map((axis) => handles.reduce((sum, { at }) => sum + at[axis]!, 0) / handles.length) as [number, number];
  const nearest = Math.min(...handles.map(({ at }) => Math.hypot(at[0] - middle[0], at[1] - middle[1]))) * scale;
  return Math.max(SMALLEST_HANDLE_HOLD, Math.min(HANDLE_HOLD, nearest));
}
