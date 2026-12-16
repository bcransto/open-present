import { describe, expect, it } from 'vitest';
import { chooseProjector, findProjector, readChosen } from '../../../../src/addons/epson-pens/projector';
import type { ChosenDisplays, Display } from '../../../../src/addons/epson-pens/projector';

const laptop: Display = { label: 'Built-in', left: 0, top: 0, width: 1470, height: 956, isPrimary: true, isInternal: true };
const epson: Display = { label: 'EPSON PJ', left: 1470, top: 0, width: 1920, height: 1080 };
const plain: Display = { ...epson, label: '' };

/** What was chosen, where it is sure that something was. */
function chosenAs(chosen: ReturnType<typeof chooseProjector>): ChosenDisplays {
  if (typeof chosen === 'string') throw new Error(`Not chosen: ${chosen}`);
  return chosen;
}

describe('which display is the projector', () => {
  it('is the one whose name says so', () => {
    expect(findProjector([laptop, epson], {})).toBe(epson);
  });

  it('is not guessed, even when there is only one', () => {
    expect(findProjector([laptop, plain], {})).toBeNull();
    expect(findProjector([laptop], {})).toBeNull();
  });

  it('is the one chosen, wherever it has been moved to', () => {
    const chosen = chosenAs(chooseProjector(plain, [laptop, plain], {}));
    const moved = { ...plain, left: -1920 };
    expect(findProjector([laptop, moved], readChosen(JSON.stringify(chosen)))).toBe(moved);
  });

  it('can be the Mac’s main display, when the teacher says so', () => {
    const main = { ...plain, isPrimary: true, isInternal: false };
    const beside = { ...laptop, isPrimary: false };
    const chosen = chosenAs(chooseProjector(main, [beside, main], {}));
    expect(findProjector([beside, main], chosen)).toBe(main);
  });

  it('cannot be a laptop’s own display beside another, main or not', () => {
    expect(chooseProjector(laptop, [laptop, plain], {})).toBe('own');
    expect(chooseProjector({ ...laptop, isPrimary: false }, [laptop, plain], {})).toBe('own');
  });

  it('can be the only display, as when mirrored, but that one is not taken for it once there are two', () => {
    const chosen = chosenAs(chooseProjector(laptop, [laptop], {}));
    expect(findProjector([laptop], chosen)).toBe(laptop);
    expect(findProjector([laptop, plain], chosen)).toBeNull();
  });

  it('is not known when two displays are alike', () => {
    const chosen = chosenAs(chooseProjector(plain, [laptop, plain], {}));
    expect(findProjector([laptop, plain, { ...plain, left: 5000 }], chosen)).toBeNull();
  });

  it('cannot be chosen when another display is just like it', () => {
    expect(chooseProjector(plain, [laptop, plain, { ...plain, left: 5000 }], {})).toBe('alike');
  });

  it('is nothing when what was remembered cannot be read', () => {
    for (const kept of [null, '', 'null', '[]', '{"among":{"label":1}}']) expect(readChosen(kept)).toEqual({});
  });
});
