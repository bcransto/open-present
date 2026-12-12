import { describe, expect, it } from 'vitest';
import { HANDLE_HOLD, SMALLEST_HANDLE_HOLD, handleHold, wordsComeFirst } from '../../../src/view/handle-hold';

/** The eight handles of a box, from its top-left corner round. */
const box = (left: number, top: number, width: number, height: number): Array<{ at: [number, number] }> =>
  [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]].map(([x, y]) => ({ at: [left + width * x!, top + height * y!] }));

describe('how wide the hold of a handle is on screen', () => {
  it('is 20 pixels for an object with room for it', () => {
    expect(HANDLE_HOLD).toBe(20);
    expect(handleHold(box(100, 100, 200, 100), 1)).toBe(20);
    // A handle 20 pixels from the middle is just far enough.
    expect(handleHold(box(0, 0, 40, 40), 1)).toBe(20);
  });

  it('is no wider than the nearest handle is from the middle of them all, across or down, so the middle half of the object is its own', () => {
    // 16 pixels square: its side handles are 8 from the middle, and reach 4 in from each edge.
    expect(handleHold(box(100, 100, 16, 16), 1)).toBe(8);
    // The shorter side decides.
    expect(handleHold(box(100, 100, 300, 24), 1)).toBe(12);
    // A text box has a handle at each side, and a line one at each end.
    expect(handleHold([{ at: [100, 50] }, { at: [130, 50] }], 1)).toBe(15);
    expect(handleHold([{ at: [100, 100] }, { at: [110, 124] }], 1)).toBe(12);
  });

  it('leaves the middle half to a picture, which has handles at its corners alone', () => {
    const corners = (size: number): Array<{ at: [number, number] }> => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => ({ at: [100 + size * x!, 100 + size * y!] }));
    // 16 pixels square: a corner's hold of 8 reaches 4 in from each edge, as a side's does.
    expect(handleHold(corners(16), 1)).toBe(8);
    // A wide one has room along its length, and its corners are as far apart as they need be.
    expect(handleHold([{ at: [0, 0] }, { at: [100, 0] }, { at: [100, 10] }, { at: [0, 10] }], 1)).toBe(20);
  });

  it('leaves the middle half of a slanting line to the line', () => {
    // 20 across and 20 down: each hold is a square, and reaches 5 across and 5 down from its end.
    expect(handleHold([{ at: [100, 100] }, { at: [120, 120] }], 1)).toBe(10);
  });

  it('goes by the size on screen, not on the page', () => {
    expect(handleHold(box(100, 100, 16, 16), 2)).toBe(16);
    expect(handleHold(box(100, 100, 16, 16), 2.5)).toBe(20);
  });

  it('is the same however the object is turned', () => {
    // Turned 45 degrees about its corner. Its handles are drawn turned with it, so it is its own across and down that count.
    const turned = box(0, 0, 16, 16).map(({ at: [x, y] }) => ({ at: [100 + (x - y) * Math.SQRT1_2, 100 + (x + y) * Math.SQRT1_2] as [number, number] }));
    expect(handleHold(turned, 1, 45)).toBeCloseTo(8, 10);
    const corners = [turned[0]!, turned[2]!, turned[4]!, turned[6]!];
    expect(handleHold(corners, 1, 45)).toBeCloseTo(8, 10);
  });

  it('is never less than 6 pixels, which is as small as can be taken hold of', () => {
    expect(SMALLEST_HANDLE_HOLD).toBe(6);
    expect(handleHold(box(100, 100, 4, 4), 1)).toBe(6);
    expect(handleHold([{ at: [100, 100] }, { at: [100, 100] }], 1)).toBe(6);
  });

  it('is 20 pixels where there are no handles to make room for', () => {
    expect(handleHold([], 1)).toBe(20);
  });
});

describe('whether a text box’s words are pressed before the handle that lies over them', () => {
  it('is so for words too short on screen to be clear of a handle: narrower than two holds', () => {
    // A single letter is held by about a square: 22.5 points for 18 point text.
    expect(wordsComeFirst(22.5, 1)).toBe(true);
    expect(wordsComeFirst(39.9, 1)).toBe(true);
    // From two holds across, a handle covers a quarter of them at most, and both are easy to take.
    expect(wordsComeFirst(40, 1)).toBe(false);
    expect(wordsComeFirst(120, 1)).toBe(false);
  });

  it('goes by the size on screen, as a handle’s hold does', () => {
    expect(wordsComeFirst(22.5, 2)).toBe(false);
    expect(wordsComeFirst(60, 0.5)).toBe(true);
  });
});
