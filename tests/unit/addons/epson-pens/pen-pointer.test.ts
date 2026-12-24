import { describe, expect, it } from 'vitest';
import { DOUBLE_TAP_TIME, PenPointer, STEADY } from '../../../../src/addons/epson-pens/pen-pointer';
import type { PenInWindow, Surface } from '../../../../src/addons/epson-pens/pen-pointer';
import type { PenNumber } from '../../../../src/addons/epson-pens/epson';

/**
 * A stand-in for the page: a strip of named things side by side, each 100
 * pixels wide, with nothing beyond them. It writes down what it is sent.
 */
function strip(...names: string[]): Surface<string> & { sent: string[]; presses: PenNumber[] } {
  const sent: string[] = [];
  return {
    sent,
    presses: [],
    under: (x, y) => (y < 0 || x < 0 ? null : (names[Math.floor(x / 100)] ?? null)),
    shared: (a, b) => (a === b ? a : null),
    // Buttons are tapped. The page is drawn on.
    steadies: (target) => target !== 'page',
    pressing: (target) => void sent.push(`pressing ${target}`),
    send: (type, target, how) =>
      void sent.push(`${type} ${target ?? '-'} pen${how.pen} ${how.clientX},${how.clientY}${how.pressed ? ' pressed' : ''}`),
  };
}

const at = (pen: PenNumber, x: number, y: number, state: 'down' | 'near' | 'gone'): PenInWindow => ({
  pen,
  clientX: x,
  clientY: y,
  tip: state === 'down',
  inRange: state !== 'gone',
});

describe('what a pen sends in place of a mouse', () => {
  it('is a press, moves and a release when it draws on the page', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    pointer.take(at(1, 12, 10, 'down'), 10);
    pointer.take(at(1, 30, 40, 'down'), 20);
    pointer.take(at(1, 30, 40, 'near'), 30);
    expect(page.sent).toEqual([
      'pressing page',
      'pointerdown page pen1 10,10 pressed',
      'pointermove - pen1 12,10 pressed',
      'pointermove - pen1 30,40 pressed',
      'pointerup page pen1 30,40',
      'click page pen1 30,40',
    ]);
  });

  it('says which pen it is before the press is sent', () => {
    const page = strip('page');
    const order: string[] = [];
    const pointer = new PenPointer(
      { ...page, send: (type) => void order.push(type) },
      (pen) => void order.push(`pen ${pen}`),
    );
    pointer.take(at(2, 10, 10, 'down'), 0);
    expect(order).toEqual(['pen 2', 'pointerdown']);
  });

  it('drops the repeats the projector sends while a pen is held still', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    for (let n = 1; n <= 8; n++) pointer.take(at(1, 10, 10, 'down'), n);
    expect(page.sent).toHaveLength(2);
  });

  it('is a mouse moving with no button held while the pen is near the screen', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'near'), 0);
    pointer.take(at(1, 10, 10, 'near'), 1);
    pointer.take(at(1, 20, 10, 'near'), 2);
    pointer.take(at(1, 20, 10, 'gone'), 3);
    expect(page.sent).toEqual(['pointermove - pen1 10,10', 'pointermove - pen1 20,10']);
  });

  it('is a click on a button the pen taps, however unsteady the hand', () => {
    const page = strip('button', 'page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 50, 10, 'down'), 0);
    pointer.take(at(1, 50 + STEADY, 10, 'down'), 10);
    pointer.take(at(1, 52, 13, 'gone'), 20);
    // Nothing moved, and the release is where the press was.
    expect(page.sent).toEqual([
      'pressing button',
      'pointerdown button pen1 50,10 pressed',
      'pointerup button pen1 50,10',
      'click button pen1 50,10',
    ]);
  });

  it('is a drag once the pen has gone further than a wobble, and stays one', () => {
    const page = strip('row', 'row2');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 50, 10, 'down'), 0);
    pointer.take(at(1, 50, 10 + STEADY + 1, 'down'), 10);
    pointer.take(at(1, 50, 11, 'down'), 20);
    expect(page.sent.slice(2)).toEqual(['pointermove - pen1 50,17 pressed', 'pointermove - pen1 50,11 pressed']);
  });

  it('is no click when the pen is let go over something else', () => {
    const page = strip('one', 'two');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 50, 10, 'down'), 0);
    pointer.take(at(1, 150, 10, 'down'), 10);
    pointer.take(at(1, 150, 10, 'near'), 20);
    expect(page.sent.at(-1)).toBe('pointerup two pen1 150,10');
  });

  it('is a double click for two taps close together, and not for two far apart in time', () => {
    const page = strip('box');
    const pointer = new PenPointer(page);
    const tap = (when: number): void => {
      pointer.take(at(1, 50, 10, 'down'), when);
      pointer.take(at(1, 50, 10, 'gone'), when + 50);
    };
    tap(0);
    tap(200);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(1);
    // A third tap straight after starts again: it is not a second double click.
    tap(400);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(1);
    tap(400 + 50 + DOUBLE_TAP_TIME + 100);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(1);
  });

  it('is no double click for two quick drags, though each ends on the same thing', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    const drag = (when: number): void => {
      pointer.take(at(1, 10, 10, 'down'), when);
      pointer.take(at(1, 60, 10, 'down'), when + 20);
      pointer.take(at(1, 10, 10, 'down'), when + 40);
      pointer.take(at(1, 10, 10, 'gone'), when + 50);
    };
    drag(0);
    drag(100);
    expect(page.sent.filter((line) => line.startsWith('click'))).toHaveLength(2);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(0);
    // Nor is a tap after a drag, or a drag after a tap.
    pointer.take(at(1, 10, 10, 'down'), 200);
    pointer.take(at(1, 10, 10, 'gone'), 210);
    drag(300);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(0);
  });

  it('is no double click for a tap by each pen, or for taps on two things side by side', () => {
    const page = strip('one', 'two');
    const pointer = new PenPointer(page);
    const tap = (pen: PenNumber, x: number, when: number): void => {
      pointer.take(at(pen, x, 10, 'down'), when);
      pointer.take(at(pen, x, 10, 'gone'), when + 20);
    };
    tap(1, 50, 0);
    tap(2, 50, 100);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(0);
    // Pen 2 taps again on the same thing, and that is its double tap.
    tap(2, 50, 200);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(1);
    // Ten pixels apart, but on different things.
    tap(1, 95, 1000);
    tap(1, 105, 1100);
    expect(page.sent.filter((line) => line.startsWith('dblclick'))).toHaveLength(1);
  });

  it('does not listen to the other pen while one is pressed', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    pointer.take(at(2, 60, 60, 'near'), 5);
    pointer.take(at(2, 60, 60, 'down'), 10);
    pointer.take(at(2, 60, 60, 'gone'), 15);
    expect(page.sent).toHaveLength(2);
    expect(pointer.pressed).toBe(true);
    // Once the first is lifted, the second is heard.
    pointer.take(at(1, 10, 10, 'gone'), 20);
    pointer.take(at(2, 60, 60, 'down'), 30);
    expect(page.sent.at(-1)).toBe('pointerdown page pen2 60,60 pressed');
  });

  it('presses on nothing where there is nothing, and clicks nothing', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 500, 10, 'down'), 0);
    pointer.take(at(1, 500, 10, 'gone'), 10);
    expect(page.sent).toEqual(['pressing null', 'pointerdown - pen1 500,10 pressed', 'pointerup - pen1 500,10']);
  });

  it('gives up a press when the pen is lost', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    pointer.lose();
    expect(page.sent.at(-1)).toBe('pointercancel - pen1 10,10');
    expect(pointer.pressed).toBe(false);
    // With nothing pressed there is nothing to give up.
    pointer.lose();
    expect(page.sent).toHaveLength(3);
  });
});

describe('a press cut short, with the pen never seen to lift', () => {
  it('is let go where the pen had reached, so that what was drawn is kept, and nothing is clicked', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    pointer.take(at(1, 30, 40, 'down'), 10);
    pointer.end();
    expect(page.sent.slice(-2)).toEqual(['pointermove - pen1 30,40 pressed', 'pointerup page pen1 30,40']);
    expect(pointer.pressed).toBe(false);
    // The tip is heard of again, still down. That is a new press, which is for whoever owns this to keep out.
    pointer.take(at(1, 30, 40, 'near'), 20);
    expect(page.sent.filter((line) => line.startsWith('click'))).toEqual([]);
  });

  it('is let go where it was pressed if the pen never left its steady spot, and presses no button', () => {
    const page = strip('button');
    const pointer = new PenPointer(page);
    pointer.take(at(1, 10, 10, 'down'), 0);
    pointer.take(at(1, 10 + STEADY, 10, 'down'), 10);
    pointer.end();
    expect(page.sent).toEqual(['pressing button', 'pointerdown button pen1 10,10 pressed', 'pointerup button pen1 10,10']);
  });

  it('is nothing at all with no press under way', () => {
    const page = strip('page');
    const pointer = new PenPointer(page);
    pointer.end();
    expect(page.sent).toEqual([]);
  });
});
