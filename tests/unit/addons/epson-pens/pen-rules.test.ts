import { describe, expect, it } from 'vitest';
import type { PenNumber } from '../../../../src/addons/epson-pens/epson';
import { DRAG, LONG_PRESS } from '../../../../src/addons/epson-pens/pen-button';
import type { Surface } from '../../../../src/addons/epson-pens/pen-pointer';
import { LIFTED, PenRules, SILENT } from '../../../../src/addons/epson-pens/pen-rules';
import type { PenPlaced } from '../../../../src/addons/epson-pens/pen-rules';
import { PenTurns } from '../../../../src/addons/epson-pens/pen-turns';
import type { Said } from '../../../../src/addons/epson-pens/pen-turns';

/**
 * A stand-in for the page and the app together. The page is everything left
 * of 1000 pixels, and a button is beyond it. What is sent to the page and
 * what the app is told are written down in one list, in order.
 */
function board(): { rules: PenRules<string>; seen: string[] } {
  const seen: string[] = [];
  const surface: Surface<string> = {
    under: (x) => (x < 1000 ? 'page' : 'button'),
    shared: (a, b) => (a === b ? a : null),
    steadies: (target) => target !== 'page',
    pressing: () => {},
    send: (type, _target, how) => void seen.push(`${type} pen${how.pen} ${how.clientX},${how.clientY}`),
  };
  const rules = new PenRules<string>(
    surface,
    {
      press: () => {},
      erasing: (on) => void seen.push(on ? 'rub out' : 'rubbed out'),
      button: (did, pen) => void seen.push(pen === 1 ? did : `${did} pen${pen}`),
    },
    (from) => from === 'page',
  );
  return { rules, seen };
}

/**
 * `near` is the pen close to the screen, `down` touching it, `gone` away
 * from it. `held` is with the button pressed, when the projector says the tip
 * is down whether it is or not, and `pressing` the one report before that
 * with the button alone.
 */
type State = 'near' | 'down' | 'gone' | 'pressing' | 'held';
const at = (pen: PenNumber, x: number, y: number, state: State): PenPlaced => ({
  pen,
  clientX: x,
  clientY: y,
  tip: state === 'down' || state === 'held',
  barrel: state === 'pressing' || state === 'held',
  inRange: state !== 'gone',
});
const only = (seen: string[], start: string): string[] => seen.filter((line) => line.startsWith(start));

describe('the two pens, taking turns', () => {
  it('ignores the second pen whole, tip and button, while the first is drawing', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 50, 10, 'down'), 10);
    // The second pen's button is clicked, and then held for a long press, in the air.
    rules.take(at(2, 300, 300, 'near'), 20);
    rules.take(at(2, 300, 300, 'held'), 30);
    rules.take(at(2, 300, 300, 'near'), 100);
    rules.take(at(2, 300, 300, 'held'), 200);
    rules.wake(200 + LONG_PRESS);
    rules.take(at(1, 90, 10, 'down'), 800);
    rules.take(at(1, 90, 10, 'gone'), 810);
    expect(seen).toEqual(['pointerdown pen1 10,10', 'pointermove pen1 50,10', 'pointermove pen1 90,10', 'pointerup pen1 90,10', 'click pen1 90,10']);
  });

  it('ignores the second pen while the first has its button held', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(2, 300, 300, 'down'), 20);
    rules.take(at(2, 400, 300, 'down'), 30);
    expect(only(seen, 'pointerdown')).toEqual([]);
    expect(rules.busy).toBe(1);
  });

  it('makes a pen that touched out of turn lift and start again', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(2, 300, 300, 'down'), 10);
    rules.take(at(1, 10, 10, 'gone'), 20);
    // Still down from before: not a press.
    rules.take(at(2, 320, 300, 'down'), 30);
    rules.take(at(2, 340, 300, 'down'), 40);
    expect(only(seen, 'pointerdown')).toEqual(['pointerdown pen1 10,10']);
    // Lifted, for long enough, and down again.
    rules.take(at(2, 340, 300, 'near'), 50);
    rules.take(at(2, 340, 300, 'near'), 50 + LIFTED);
    rules.take(at(2, 340, 300, 'down'), 60 + LIFTED);
    expect(only(seen, 'pointerdown')).toEqual(['pointerdown pen1 10,10', 'pointerdown pen2 340,300']);
  });

  it('listens at once to a pen that only hovered while the other was busy', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(2, 300, 300, 'near'), 10);
    rules.take(at(1, 10, 10, 'gone'), 20);
    rules.take(at(2, 300, 300, 'down'), 30);
    expect(seen.at(-1)).toBe('pointerdown pen2 300,300');
  });
});

describe('the button on a pen, with no stroke under way', () => {
  it('undoes at a click, and presses nothing though the projector says the tip is down', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'pressing'), 10);
    rules.take(at(1, 12, 16, 'held'), 20);
    rules.take(at(1, 12, 16, 'near'), 150);
    expect(only(seen, 'click')).toEqual(['click']);
    expect(only(seen, 'pointerdown')).toEqual([]);
  });

  it('does nothing after a click until the tip has really lifted', () => {
    const { rules, seen } = board();
    // The pen is on the wall the whole time. The projector says so before the button and after it.
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    // Let go: a lift that did not happen, and the tip again 25 milliseconds later.
    rules.take(at(1, 10, 10, 'near'), 150);
    rules.take(at(1, 10, 10, 'down'), 175);
    rules.take(at(1, 40, 10, 'down'), 300);
    rules.take(at(1, 80, 10, 'down'), 900);
    expect(only(seen, 'pointerdown')).toEqual([]);
    // Really lifted, and put down again.
    rules.take(at(1, 80, 10, 'near'), 1000);
    rules.take(at(1, 80, 10, 'down'), 1000 + LIFTED);
    expect(only(seen, 'pointerdown')).toEqual(['pointerdown pen1 80,10']);
  });

  it('takes a button that bounces for one click', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(1, 10, 10, 'near'), 150);
    rules.take(at(1, 10, 10, 'held'), 160);
    rules.take(at(1, 10, 10, 'near'), 170);
    rules.take(at(1, 10, 10, 'held'), 180);
    rules.take(at(1, 10, 10, 'near'), 190);
    expect(only(seen, 'click')).toEqual(['click']);
    // A second click, after a pause, is a second click.
    rules.take(at(1, 10, 10, 'near'), 190 + LIFTED);
    rules.take(at(1, 10, 10, 'held'), 200 + LIFTED);
    rules.take(at(1, 10, 10, 'near'), 300 + LIFTED);
    expect(only(seen, 'click')).toEqual(['click', 'click']);
  });

  it('is a long press by the clock, once, with the pen held still and silent', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    expect(rules.wakeAt).toBe(10 + LONG_PRESS);
    rules.wake(10 + LONG_PRESS);
    rules.take(at(1, 10, 10, 'held'), 700);
    rules.take(at(1, 10, 10, 'near'), 800);
    expect(seen.filter((line) => line === 'long' || line === 'click')).toEqual(['long']);
  });

  it('rubs out when swept over the page, touching or not, and keeps what was rubbed out', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(1, 10 + DRAG + 1, 10, 'held'), 20);
    rules.take(at(1, 100, 10, 'held'), 30);
    rules.take(at(1, 100, 10, 'near'), 40);
    expect(seen.slice(seen.indexOf('rub out'))).toEqual([
      'rub out',
      'pointerdown pen1 10,10',
      `pointermove pen1 ${10 + DRAG + 1},10`,
      'pointermove pen1 100,10',
      'pointerup pen1 100,10',
      'click pen1 100,10',
      'rubbed out',
    ]);
    // The tip the projector reports after the button is let go draws nothing.
    rules.take(at(1, 100, 10, 'down'), 60);
    rules.take(at(1, 150, 10, 'down'), 70);
    expect(only(seen, 'pointerdown')).toHaveLength(1);
  });

  it('rubs nothing out when the sweep began over a button', () => {
    const { rules, seen } = board();
    rules.take(at(1, 1050, 10, 'near'), 0);
    rules.take(at(1, 1050, 10, 'held'), 10);
    rules.take(at(1, 900, 10, 'held'), 20);
    rules.take(at(1, 900, 10, 'near'), 30);
    expect(seen.filter((line) => !line.startsWith('pointermove'))).toEqual([]);
  });
});

describe('the button on a pen, saying whose it is', () => {
  it('names the pen that clicked, and the pen that held, by the clock or by a report', () => {
    const { rules, seen } = board();
    rules.take(at(2, 10, 10, 'near'), 0);
    rules.take(at(2, 10, 10, 'held'), 10);
    rules.take(at(2, 10, 10, 'near'), 150);
    rules.take(at(2, 10, 10, 'gone'), 160);
    rules.take(at(2, 10, 10, 'near'), 1000);
    rules.take(at(2, 10, 10, 'held'), 1010);
    rules.wake(1010 + LONG_PRESS);
    rules.take(at(2, 10, 10, 'gone'), 1700);
    rules.take(at(2, 10, 10, 'near'), 2000);
    rules.take(at(2, 10, 10, 'held'), 2010);
    rules.take(at(2, 10, 10, 'held'), 2010 + LONG_PRESS);
    expect(seen.filter((line) => line.endsWith('pen2') && !line.startsWith('pointer'))).toEqual(['click pen2', 'long pen2', 'long pen2']);
  });
});

describe('the button on a pen, part way through a stroke', () => {
  it('drops the stroke and tells the app nothing, and the pen does nothing more until it has lifted', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 50, 10, 'down'), 10);
    rules.take(at(1, 60, 10, 'held'), 20);
    const dropped = ['pointerdown pen1 10,10', 'pointermove pen1 50,10', 'pointercancel pen1 10,10'];
    expect(seen).toEqual(dropped);
    // Held on, swept along, held for a long time, and let go: none of it is a use of the button.
    rules.take(at(1, 200, 10, 'held'), 30);
    rules.take(at(1, 200, 10, 'held'), 30 + LONG_PRESS);
    rules.take(at(1, 200, 10, 'near'), 700);
    rules.take(at(1, 200, 10, 'down'), 725);
    rules.take(at(1, 260, 10, 'down'), 740);
    expect(seen).toEqual(dropped);
    expect(rules.busy).toBeNull();
  });
});

describe('a hold of the button', () => {
  it('ends with no click when the pen is taken away from the screen', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(1, 10, 10, 'gone'), 100);
    expect(seen.filter((line) => line === 'long' || line === 'click')).toEqual([]);
    expect(rules.busy).toBeNull();
    expect(rules.wakeAt).toBeNull();
    // Brought back, it draws at once.
    rules.take(at(1, 10, 10, 'down'), 200);
    expect(seen.at(-1)).toBe('pointerdown pen1 10,10');
  });

  it('ends when the pen goes silent, and the other pen is free again', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.wake(10 + LONG_PRESS);
    expect(rules.wakeAt).toBe(10 + SILENT);
    rules.wake(10 + SILENT);
    expect(rules.busy).toBeNull();
    expect(rules.wakeAt).toBeNull();
    rules.take(at(2, 300, 300, 'down'), 10 + SILENT + 10);
    expect(seen.at(-1)).toBe('pointerdown pen2 300,300');
    // The first pen is heard from again with its button still held. It is not a new press of it.
    rules.take(at(2, 300, 300, 'gone'), 3000);
    rules.take(at(1, 10, 10, 'held'), 3010);
    rules.take(at(1, 10, 10, 'near'), 3100);
    expect(seen.filter((line) => line === 'long' || line === 'click')).toEqual(['long']);
  });

  it('stops rubbing out when the pen goes silent', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(1, 100, 10, 'held'), 20);
    rules.wake(20 + SILENT);
    // Nothing is clicked: the pen was not seen to let go.
    expect(seen.slice(-3)).toEqual(['pointermove pen1 100,10', 'pointerup pen1 100,10', 'rubbed out']);
    expect(rules.busy).toBeNull();
    // Heard of again with its button still held, it does not rub out again, however far it is swept or long it is
    // held, nor click, nor draw, until it has lifted.
    const before = seen.length;
    rules.take(at(1, 150, 10, 'held'), 30 + SILENT);
    rules.take(at(1, 250, 10, 'held'), 40 + SILENT);
    rules.take(at(1, 250, 10, 'held'), 40 + SILENT + LONG_PRESS);
    rules.wake(40 + SILENT + LONG_PRESS);
    rules.take(at(1, 250, 10, 'near'), 50 + SILENT + LONG_PRESS);
    rules.take(at(1, 250, 10, 'down'), 75 + SILENT + LONG_PRESS);
    expect(seen.slice(before)).toEqual([]);
    expect(rules.busy).toBeNull();
  });

  it('ends when the projector is unplugged', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.take(at(1, 100, 10, 'held'), 20);
    rules.lose();
    expect(seen.slice(-2)).toEqual(['pointercancel pen1 10,10', 'rubbed out']);
    expect(rules.busy).toBeNull();
    expect(rules.wakeAt).toBeNull();
  });
});

describe('a stroke cut short', () => {
  it('is kept, ended where it had reached, once the pen has said nothing for two seconds', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 50, 10, 'down'), 10);
    expect(rules.wakeAt).toBe(10 + SILENT);
    // Woken early, as for some other reason, it is left alone.
    rules.wake(10 + SILENT - 1);
    expect(rules.busy).toBe(1);
    rules.wake(10 + SILENT);
    expect(seen).toEqual(['pointerdown pen1 10,10', 'pointermove pen1 50,10', 'pointerup pen1 50,10']);
    expect(rules.busy).toBeNull();
    expect(rules.wakeAt).toBeNull();
  });

  it('by silence is gone on with as a new stroke, from where the pen is, when the pen is heard of again still down', () => {
    // A pen held quite still against the wall may send nothing. It has not lifted, and what is drawn after is not lost.
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 50, 10, 'down'), 10);
    rules.wake(10 + SILENT);
    rules.take(at(1, 60, 10, 'down'), SILENT + 500);
    rules.take(at(1, 90, 10, 'down'), SILENT + 510);
    rules.take(at(1, 90, 10, 'gone'), SILENT + 520);
    expect(seen).toEqual([
      'pointerdown pen1 10,10',
      'pointermove pen1 50,10',
      'pointerup pen1 50,10',
      'pointerdown pen1 60,10',
      'pointermove pen1 90,10',
      'pointerup pen1 90,10',
      'click pen1 90,10',
    ]);
  });

  it('by silence, and the pen heard of again with its button held, is the button pressed part way through a stroke as far as anyone can tell: nothing comes of the button', () => {
    for (const then of ['let go', 'held on', 'swept'] as const) {
      const { rules, seen } = board();
      rules.take(at(1, 10, 10, 'down'), 0);
      rules.take(at(1, 50, 10, 'down'), 10);
      rules.wake(10 + SILENT);
      const kept = [...seen];
      expect(kept.at(-1)).toBe('pointerup pen1 50,10');
      const t = SILENT + 500;
      rules.take(at(1, 50, 10, 'held'), t);
      if (then === 'held on') {
        rules.wake(t + LONG_PRESS);
        rules.take(at(1, 50, 10, 'held'), t + LONG_PRESS + 100);
      }
      if (then === 'swept') rules.take(at(1, 50 + DRAG + 50, 10, 'held'), t + 10);
      // The button is let go with the tip on the wall: the projector makes up a lift, and says the tip is down again
      // 25 milliseconds later. That draws nothing either.
      const letGo = then === 'let go' ? t + 100 : t + 800;
      rules.take(at(1, 50, 10, 'near'), letGo);
      rules.take(at(1, 50, 10, 'down'), letGo + 25);
      rules.take(at(1, 90, 10, 'down'), letGo + 300);
      expect(seen.filter((line) => !line.startsWith('pointermove'))).toEqual(kept.filter((line) => !line.startsWith('pointermove')));
      expect(rules.busy).toBeNull();
      // Lifted, the pen draws and its button clicks as ever.
      rules.take(at(1, 50, 10, 'gone'), t + 900);
      rules.take(at(1, 10, 10, 'near'), t + 1000);
      rules.take(at(1, 10, 10, 'held'), t + 1010);
      rules.take(at(1, 10, 10, 'near'), t + 1100);
      expect(seen.at(-1)).toBe('click');
    }
  });

  it('by silence leaves the pen’s button as it ever was once the pen has been heard of with it not held', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.wake(SILENT);
    // Heard of again near the screen, lifted. Then its button is clicked.
    rules.take(at(1, 10, 10, 'near'), SILENT + 500);
    rules.take(at(1, 10, 10, 'held'), SILENT + 510);
    rules.take(at(1, 10, 10, 'near'), SILENT + 600);
    expect(seen.at(-1)).toBe('click');
  });

  it('leaves the other pen free, where it was kept out before', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.wake(SILENT);
    rules.take(at(2, 300, 300, 'down'), SILENT + 10);
    expect(seen.at(-1)).toBe('pointerdown pen2 300,300');
  });

  it('is counted silent from the last report, each one putting the two seconds off', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 10, 10, 'down'), 1500);
    expect(rules.wakeAt).toBe(1500 + SILENT);
    rules.wake(SILENT);
    expect(rules.busy).toBe(1);
    rules.take(at(1, 10, 10, 'gone'), 1600);
    expect(rules.wakeAt).toBeNull();
    expect(only(seen, 'pointerup')).toEqual(['pointerup pen1 10,10']);
  });

  it('is kept when it is cut short at once, as when another app comes to the front, and so is what was rubbed out', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(1, 50, 10, 'down'), 10);
    rules.cutShort();
    expect(seen.at(-1)).toBe('pointerup pen1 50,10');
    expect(rules.busy).toBeNull();
    rules.take(at(1, 60, 10, 'down'), 30);
    expect(only(seen, 'pointerdown')).toHaveLength(1);

    rules.take(at(1, 60, 10, 'gone'), 40);
    rules.take(at(1, 10, 10, 'near'), 50);
    rules.take(at(1, 10, 10, 'held'), 60);
    rules.take(at(1, 100, 10, 'held'), 70);
    rules.cutShort();
    // Nothing is clicked: the pen was not seen to let go.
    expect(seen.slice(-3)).toEqual(['pointermove pen1 100,10', 'pointerup pen1 100,10', 'rubbed out']);
    expect(rules.busy).toBeNull();
    expect(rules.wakeAt).toBeNull();
    // And the pen, its button held when last heard of, rubs out no more and draws nothing until it has lifted.
    rules.take(at(1, 150, 10, 'held'), 90);
    rules.take(at(1, 150, 10, 'down'), 100);
    expect(only(seen, 'pointerdown')).toHaveLength(2);
  });

  it('by nothing at all when no pen is in the middle of anything, and a button being held is given up with no click', () => {
    const { rules, seen } = board();
    rules.cutShort();
    rules.take(at(1, 10, 10, 'near'), 10);
    rules.take(at(1, 10, 10, 'held'), 20);
    rules.cutShort();
    rules.take(at(1, 10, 10, 'near'), 40);
    expect(seen.filter((line) => !line.startsWith('pointermove'))).toEqual([]);
    expect(rules.busy).toBeNull();
  });
});


describe('a pen that is another window’s to answer to', () => {
  it('is not listened to here until its tip has been up long enough to have really lifted', () => {
    const { rules, seen } = board();
    rules.elsewhere(at(1, 10, 10, 'held'), 0);
    // The button is let go with the tip on the wall, and the projector makes up a lift.
    rules.elsewhere(at(1, 10, 10, 'near'), 100);
    rules.take(at(1, 10, 10, 'down'), 125);
    rules.take(at(1, 60, 10, 'down'), 135);
    expect(seen).toEqual([]);

    rules.elsewhere(at(1, 10, 10, 'near'), 200);
    rules.take(at(1, 10, 10, 'near'), 200 + LIFTED);
    rules.take(at(1, 10, 10, 'down'), 210 + LIFTED);
    expect(only(seen, 'pointerdown')).toHaveLength(1);
  });

  it('is listened to here at once if it never touched, or has left the screen', () => {
    const { rules, seen } = board();
    rules.elsewhere(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'down'), 10);
    expect(only(seen, 'pointerdown')).toHaveLength(1);
    rules.elsewhere(at(2, 10, 10, 'down'), 20);
    rules.take(at(1, 10, 10, 'gone'), 30);
    rules.elsewhere(at(2, 10, 10, 'gone'), 40);
    rules.take(at(2, 10, 10, 'down'), 50);
    expect(only(seen, 'pointerdown')).toHaveLength(2);
  });

  it('leaves no dot in the window in front when it rubs out from the one beneath and its button is let go over the front one', () => {
    // The front window covers the part left of 500. Each is told at once what the other says.
    const windows = [
      { ...board(), covers: (x: number) => x < 500, turns: new PenTurns('front', 2, (said: Said) => windows[1]!.turns.heard(said, now)) },
      { ...board(), covers: () => true, turns: new PenTurns('beneath', 1, (said: Said) => windows[0]!.turns.heard(said, now)) },
    ];
    let now = 0;
    const report = (pen: PenPlaced, when: number): void => {
      now = when;
      for (const { rules, turns, covers } of windows) {
        const busy = (): boolean => rules.busy === pen.pen;
        const over = busy() || covers(pen.clientX);
        if (over) turns.over(pen.pen, busy(), now);
        if (over && turns.ours(pen.pen, now)) {
          rules.take(pen, now);
          turns.over(pen.pen, busy(), now);
        } else rules.elsewhere(pen, now);
        if (!over || !pen.inRange) turns.gone(pen.pen);
      }
    };
    const [front, beneath] = windows as [(typeof windows)[0], (typeof windows)[0]];
    report(at(1, 800, 10, 'near'), 0);
    report(at(1, 800, 10, 'held'), 10);
    report(at(1, 600, 10, 'held'), 20);
    report(at(1, 300, 10, 'held'), 30);
    expect(beneath.seen).toContain('rub out');
    report(at(1, 300, 10, 'near'), 40);
    report(at(1, 300, 10, 'near'), 50);
    report(at(1, 300, 10, 'down'), 65);
    report(at(1, 300, 10, 'down'), 75);
    report(at(1, 300, 10, 'gone'), 85);
    expect(beneath.seen.at(-1)).toBe('rubbed out');
    expect(only(front.seen, 'pointerdown')).toEqual([]);
  });
});

describe('giving up what the pens were in the middle of', () => {
  it('leaves both pens having to lift, the one that was drawing and one that touched out of turn', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'down'), 0);
    rules.take(at(2, 300, 10, 'down'), 10);
    rules.lose();
    expect(seen.at(-1)).toBe('pointercancel pen1 10,10');
    rules.take(at(1, 60, 10, 'down'), 20);
    rules.take(at(2, 350, 10, 'down'), 30);
    expect(only(seen, 'pointerdown')).toHaveLength(1);

    rules.take(at(1, 60, 10, 'gone'), 40);
    rules.take(at(1, 60, 10, 'down'), 50);
    expect(only(seen, 'pointerdown')).toHaveLength(2);
  });

  it('leaves a pen that was touching out of sight having to lift, whatever the other pen says meanwhile', () => {
    const { rules, seen } = board();
    // A hidden tab gives up at every report it hears.
    rules.lose();
    rules.elsewhere(at(1, 10, 10, 'down'), 0);
    rules.lose();
    rules.elsewhere(at(2, 300, 10, 'near'), 10);
    rules.take(at(1, 60, 10, 'down'), 20);
    expect(only(seen, 'pointerdown')).toEqual([]);
  });

  it('leaves a pen whose button was held having to lift', () => {
    const { rules, seen } = board();
    rules.take(at(1, 10, 10, 'near'), 0);
    rules.take(at(1, 10, 10, 'held'), 10);
    rules.lose();
    rules.take(at(1, 10, 10, 'near'), 20);
    rules.take(at(1, 10, 10, 'down'), 45);
    expect(seen.filter((line) => !line.startsWith('pointermove'))).toEqual([]);
  });
});
