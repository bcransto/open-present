/**
 * The highest stacking number an object may be given. The class ink sits
 * above every object, at 99999 in page-view.css, so objects stay well below.
 */
export const HIGHEST_STACKING_NUMBER = 90_000;

/**
 * A stacking number for each thing on a page, bottom first: a higher number
 * is drawn on top. All that matters about the numbers is that they run
 * upwards, so gaps are fine.
 *
 * Whatever already has a number keeps it wherever that still leaves the
 * numbers running upwards. So taking one thing away renumbers nothing, and
 * something new on top just takes the next number up. A page can hold
 * thousands of strokes of ink, and rubbing one out must not mean giving every
 * stroke above it a new number.
 *
 * Only when the numbers held no longer run upwards, as after a reorder, or
 * there is no room between two of them for something new, is everything
 * numbered afresh from 0. A stroke of permanent ink rubbed through the
 * middle is one such: what is left beyond the cut is a new object straight
 * above the stroke, with no number free between that and the next. That is
 * once for a rub, when the eraser lifts, and only while preparing: class ink
 * is not stacked by these numbers.
 *
 * @param held the number each thing has now, bottom first, or -1 for one that has none yet
 */
export function stackingNumbers(held: readonly number[]): number[] {
  const numbers: number[] = [];
  let last = -1;
  for (const number of held) {
    if (number >= 0 && number <= last) return afresh(held.length);
    last = number >= 0 ? number : last + 1;
    numbers.push(last);
  }
  return last > HIGHEST_STACKING_NUMBER ? afresh(held.length) : numbers;
}

const afresh = (count: number): number[] => Array.from({ length: count }, (_, index) => index);
