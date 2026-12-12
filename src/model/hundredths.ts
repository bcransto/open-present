/**
 * The hundredths of a point that a lesson's places and sizes are saved on.
 * This file asks nothing of the rest of the model, so any part of it can ask here.
 */

/** A number to a hundredth: of a point for a place or a length, of a degree for an angle. */
export const toHundredths = (value: number): number => Math.round(value * 100) / 100;

/**
 * A place or a length as it is saved: to a hundredth of a point, and never
 * minus nothing, which a number just under nothing rounds to. Whatever writes
 * a place or a size into a lesson asks here.
 */
export const saved = (value: number): number => toHundredths(value) + 0;

/**
 * A stretch along one way of the page as it is saved: where it starts, and
 * how far it runs from there, which can be less than nothing. Both its ends
 * are put on the hundredths and its length is measured between them, so it
 * ends on the hundredth nearest to where it was to end. A start and a length
 * each rounded by itself can end a hundredth past that: over the edge of the
 * page, for a shape drawn to it.
 */
export function savedRun(from: number, by: number): [from: number, by: number] {
  const start = saved(from);
  return [start, saved(toHundredths(from + by) - start)];
}
