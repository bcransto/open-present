import { describe, expect, it } from 'vitest';
import { HANDLE_HOLD, SMALLEST_HANDLE_HOLD, handleHold } from '../../../src/view/handle-hold';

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

  it('is no wider than the nearest handle is from the middle of them all, so the middle half of the object is its own', () => {
    // 16 pixels square: its side handles are 8 from the middle, and reach 4 in from each edge.
    expect(handleHold(box(100, 100, 16, 16), 1)).toBe(8);
    // The shorter side decides.
    expect(handleHold(box(100, 100, 300, 24), 1)).toBe(12);
    // A text box has a handle at each side, and a line one at each end.
    expect(handleHold([{ at: [100, 50] }, { at: [130, 50] }], 1)).toBe(15);
    expect(handleHold([{ at: [100, 100] }, { at: [106, 108] }], 1)).toBe(6);
  });

  it('goes by the size on screen, not on the page', () => {
    expect(handleHold(box(100, 100, 16, 16), 2)).toBe(16);
    expect(handleHold(box(100, 100, 16, 16), 2.5)).toBe(20);
  });

  it('is the same however the object is turned', () => {
    const turned = box(0, 0, 16, 16).map(({ at: [x, y] }) => ({ at: [100 + (x - y) * Math.SQRT1_2, 100 + (x + y) * Math.SQRT1_2] as [number, number] }));
    expect(handleHold(turned, 1)).toBeCloseTo(8, 10);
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
