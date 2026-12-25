/**
 * Numbers for a test that tries many cases: the same numbers every run, from a small generator of its own and
 * not the clock's, so that a case that fails can be looked at again.
 */

/** Gives numbers from 0 up to 1, one after another, the same each time for the same seed. */
export function numbersFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Gives a number between two, on the hundredths, from the next of those numbers. */
export function hundredthsFrom(next: () => number): (from: number, to: number) => number {
  return (from, to) => Math.round((from + next() * (to - from)) * 100) / 100;
}
