import { describe, expect, it } from 'vitest';
import { HOLDS_GOOD, PenTurns, isSaid } from '../../../../src/addons/epson-pens/pen-turns';
import type { Said } from '../../../../src/addons/epson-pens/pen-turns';

/** Two windows that hear each other only when `deliver` is called, as messages take a moment to arrive. */
function two(frontA: number, frontB: number) {
  const post: Array<[PenTurns, Said]> = [];
  const a: PenTurns = new PenTurns('a', frontA, (said) => void post.push([b, said]));
  const b: PenTurns = new PenTurns('b', frontB, (said) => void post.push([a, said]));
  const deliver = (now: number): void => {
    for (const [to, said] of post.splice(0)) to.heard(said, now);
  };
  return { a, b, deliver };
}

describe('which window answers to a pen', () => {
  it('is the only one the pen is over', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, false, 0);
    deliver(0);
    expect(a.ours(1, 0)).toBe(true);
    expect(b.ours(1, 0)).toBe(false);
  });

  it('is the one that came to the front last', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, false, 0);
    b.over(1, false, 0);
    deliver(0);
    expect([a.ours(1, 0), b.ours(1, 0)]).toEqual([false, true]);
    a.cameToFront(3);
    a.over(1, false, 10);
    deliver(10);
    expect([a.ours(1, 10), b.ours(1, 10)]).toEqual([true, false]);
  });

  it('is exactly one when neither is known to have come to the front', () => {
    const { a, b, deliver } = two(0, 0);
    a.over(1, false, 0);
    b.over(1, false, 0);
    deliver(0);
    expect(a.ours(1, 0)).not.toBe(b.ours(1, 0));
  });

  it('keeps a pen that is busy in it, whatever comes to the front', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, true, 0);
    b.over(1, false, 0);
    deliver(0);
    expect([a.ours(1, 0), b.ours(1, 0)]).toEqual([true, false]);
  });

  it('is settled on one when both began before either heard the other', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, true, 0);
    b.over(1, true, 0);
    expect([a.ours(1, 0), b.ours(1, 0)]).toEqual([true, true]);
    deliver(5);
    expect([a.ours(1, 5), b.ours(1, 5)]).toEqual([false, true]);
  });

  it('is settled for each pen by itself', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, true, 0);
    b.over(2, true, 0);
    deliver(0);
    expect([a.ours(1, 0), b.ours(2, 0)]).toEqual([true, true]);
  });

  it('is the other at once when the pen goes, and after a while when a window closes without a word', () => {
    const { a, b, deliver } = two(1, 2);
    a.over(1, false, 0);
    b.over(1, false, 0);
    deliver(0);
    expect(a.ours(1, HOLDS_GOOD - 1)).toBe(false);
    expect(a.ours(1, HOLDS_GOOD)).toBe(true);
    b.gone(1);
    deliver(10);
    expect(a.ours(1, 10)).toBe(true);
  });

  it('knows what a window says from anything else', () => {
    expect(isSaid({ window: 'a', pen: 1, over: true, busy: false, front: 0 })).toBe(true);
    for (const other of [null, 'a', {}, { window: 'a', pen: 3, over: true, busy: false, front: 0 }]) expect(isSaid(other)).toBe(false);
  });
});
