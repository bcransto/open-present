import { describe, expect, it } from 'vitest';
import { DOUBLE_CLICK, PenClicks } from '../../../../src/addons/epson-pens/pen-clicks';

describe("clicks of the button on a pen's side", () => {
  it('are one click once no second has come in time', () => {
    const clicks = new PenClicks();
    expect(clicks.take(1, 100)).toEqual([]);
    expect(clicks.dueAt).toBe(100 + DOUBLE_CLICK);
    expect(clicks.due(100 + DOUBLE_CLICK - 1)).toBeNull();
    expect(clicks.due(100 + DOUBLE_CLICK)).toEqual({ pen: 1, times: 1 });
    // It is given out once.
    expect(clicks.dueAt).toBeNull();
    expect(clicks.due(100 + DOUBLE_CLICK + 50)).toBeNull();
  });

  it('are a double click when the same pen clicks again in time, and no single click as well', () => {
    const clicks = new PenClicks();
    clicks.take(2, 100);
    expect(clicks.take(2, 100 + DOUBLE_CLICK)).toEqual([{ pen: 2, times: 2 }]);
    expect(clicks.dueAt).toBeNull();
    expect(clicks.due(5000)).toBeNull();
  });

  it('are two single clicks when the second comes too late, even if nobody asked in between', () => {
    const clicks = new PenClicks();
    clicks.take(1, 100);
    expect(clicks.take(1, 101 + DOUBLE_CLICK)).toEqual([{ pen: 1, times: 1 }]);
    expect(clicks.due(101 + 2 * DOUBLE_CLICK)).toEqual({ pen: 1, times: 1 });
  });

  it('are a third click waiting after a double click, not a second double', () => {
    const clicks = new PenClicks();
    clicks.take(1, 0);
    clicks.take(1, 200);
    expect(clicks.take(1, 400)).toEqual([]);
    expect(clicks.due(400 + DOUBLE_CLICK)).toEqual({ pen: 1, times: 1 });
  });

  it('are a click each when the two pens click one after the other', () => {
    const clicks = new PenClicks();
    clicks.take(1, 0);
    expect(clicks.take(2, 100)).toEqual([{ pen: 1, times: 1 }]);
    expect(clicks.due(100 + DOUBLE_CLICK)).toEqual({ pen: 2, times: 1 });
  });

  it('are forgotten when lost', () => {
    const clicks = new PenClicks();
    clicks.take(1, 0);
    clicks.lose();
    expect(clicks.dueAt).toBeNull();
    expect(clicks.due(DOUBLE_CLICK)).toBeNull();
  });
});
