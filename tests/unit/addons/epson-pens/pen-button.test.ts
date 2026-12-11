import { describe, expect, it } from 'vitest';
import { DRAG, LONG_PRESS, PenButton } from '../../../../src/addons/epson-pens/pen-button';

/** A pen near the screen at a point of the window, with its button as given. */
const at = (barrel: boolean, clientX = 100, clientY = 100, pen: 1 | 2 = 1) => ({ pen, barrel, inRange: true, clientX, clientY });
const gone = { pen: 1 as const, barrel: false, inRange: false, clientX: 100, clientY: 100 };

describe("the button on a pen's side", () => {
  it('is clicked when it is pressed and let go', () => {
    const button = new PenButton();
    expect(button.take(at(true), 0)).toBeNull();
    expect(button.held).toBe(true);
    expect(button.take(at(false), 120)).toBe('click');
    expect(button.held).toBe(false);
  });

  it('is still clicked if pressing it jogs the pen', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    // A real click moved the pen 8 pixels: see probes/EPSON-PEN.md.
    expect(button.take(at(true, 103, 108), 80)).toBeNull();
    expect(button.take(at(false, 103, 108), 150)).toBe('click');
  });

  it('is long pressed as soon as it has been held long enough, and only once', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    expect(button.due(LONG_PRESS - 1)).toBeNull();
    expect(button.due(LONG_PRESS)).toBe('long');
    expect(button.due(LONG_PRESS + 100)).toBeNull();
    expect(button.take(at(false), LONG_PRESS + 200)).toBeNull();
  });

  it('is long pressed by a report that comes while it is held, with no clock asked', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    expect(button.take(at(true), LONG_PRESS + 5)).toBe('long');
  });

  it('is long pressed when let go late, if nobody asked in between', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    expect(button.take(at(false), LONG_PRESS + 50)).toBe('long');
  });

  it('is dragged once the pen has gone far with it held, from where it was pressed', () => {
    const button = new PenButton();
    button.take(at(true, 100, 100), 0);
    expect(button.take(at(true, 100 + DRAG, 100), 50)).toBeNull();
    expect(button.dragging).toBe(false);
    expect(button.take(at(true, 101 + DRAG, 100), 60)).toBe('drag');
    expect(button.dragging).toBe(true);
    expect(button.from).toEqual({ clientX: 100, clientY: 100 });
    // It is said once, and the drag is neither a long press nor a click.
    expect(button.take(at(true, 300, 100), LONG_PRESS + 100)).toBeNull();
    expect(button.due(LONG_PRESS + 200)).toBeNull();
    expect(button.take(at(false, 300, 100), LONG_PRESS + 300)).toBeNull();
    expect(button.dragging).toBe(false);
  });

  it('is not dragged by a pen that wanders after a long press', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    button.due(LONG_PRESS);
    expect(button.take(at(true, 400, 400), LONG_PRESS + 100)).toBeNull();
    expect(button.dragging).toBe(false);
  });

  it('is not clicked by a pen taken away from the screen with it held', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    expect(button.take(gone, 100)).toBeNull();
    expect(button.held).toBe(false);
    expect(button.due(LONG_PRESS + 100)).toBeNull();
  });

  it('is listened to on one pen at a time', () => {
    const button = new PenButton();
    button.take(at(true, 100, 100, 1), 0);
    expect(button.take(at(true, 500, 500, 2), 50)).toBeNull();
    expect(button.take(at(false, 500, 500, 2), 80)).toBeNull();
    expect(button.take(at(false, 100, 100, 1), 120)).toBe('click');
  });

  it('is forgotten when the pens are lost', () => {
    const button = new PenButton();
    button.take(at(true), 0);
    button.lose();
    expect(button.take(at(false), 100)).toBeNull();
  });
});
