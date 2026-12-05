import { describe, expect, it } from 'vitest';
import { EDGE_ZONE, FASTEST_EDGE_SCROLL, edgeScrollSpeed } from '../../../src/tools/edge-scroll';

/** A page area from 100 down to 700 on screen. */
const TOP = 100;
const BOTTOM = 700;
/** Pressed in the middle, well clear of both edges. */
const speed = (y: number, pressedY = 400): number => edgeScrollSpeed(y, pressedY, TOP, BOTTOM);

describe('how fast a drag near the edge of the page area scrolls the page', () => {
  it('is not at all while the pointer is clear of both edges', () => {
    expect(speed(400)).toBe(0);
    expect(speed(TOP + EDGE_ZONE)).toBe(0);
    expect(speed(BOTTOM - EDGE_ZONE)).toBe(0);
  });

  it('is downwards near the bottom edge, faster the nearer, and fastest at the edge', () => {
    const half = speed(BOTTOM - EDGE_ZONE / 2);
    expect(half).toBeCloseTo(FASTEST_EDGE_SCROLL / 2);
    expect(speed(BOTTOM - EDGE_ZONE / 4)).toBeGreaterThan(half);
    expect(speed(BOTTOM)).toBe(FASTEST_EDGE_SCROLL);
  });

  it('is upwards near the top edge, the same way', () => {
    expect(speed(TOP + EDGE_ZONE / 2)).toBeCloseTo(-FASTEST_EDGE_SCROLL / 2);
    expect(speed(TOP)).toBe(-FASTEST_EDGE_SCROLL);
  });

  it('is no faster past the edge, where a mouse can go and a finger cannot', () => {
    expect(speed(BOTTOM + 300)).toBe(FASTEST_EDGE_SCROLL);
    expect(speed(TOP - 300)).toBe(-FASTEST_EDGE_SCROLL);
  });

  describe('when the press landed near an edge already', () => {
    const pressedY = BOTTOM - 20;

    it('does not scroll where it was pressed, or on the way back from the edge', () => {
      expect(speed(pressedY, pressedY)).toBe(0);
      expect(speed(pressedY - 10, pressedY)).toBe(0);
    });

    it('scrolls once the pointer goes nearer the edge than it was pressed, and is fastest at the edge', () => {
      expect(speed(pressedY + 10, pressedY)).toBeCloseTo(FASTEST_EDGE_SCROLL / 2);
      expect(speed(BOTTOM, pressedY)).toBe(FASTEST_EDGE_SCROLL);
    });

    it('still scrolls the other way as usual', () => {
      expect(speed(TOP, pressedY)).toBe(-FASTEST_EDGE_SCROLL);
    });

    it('does the same at the top edge', () => {
      expect(speed(TOP + 20, TOP + 20)).toBe(0);
      expect(speed(TOP + 10, TOP + 20)).toBeCloseTo(-FASTEST_EDGE_SCROLL / 2);
    });

    it('does not leap to full speed from a press almost on the edge', () => {
      expect(Math.abs(speed(BOTTOM - 1, BOTTOM - 2))).toBeLessThan(FASTEST_EDGE_SCROLL / 4);
    });
  });
});
