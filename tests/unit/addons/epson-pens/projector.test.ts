import { describe, expect, it } from 'vitest';
import { chooseProjector, findProjector, readChosen } from '../../../../src/addons/epson-pens/projector';
import type { Display } from '../../../../src/addons/epson-pens/projector';

const laptop: Display = { label: 'Built-in', left: 0, top: 0, width: 1470, height: 956, isPrimary: true, isInternal: true };
const epson: Display = { label: 'EPSON PJ', left: 1470, top: 0, width: 1920, height: 1080 };
const plain: Display = { ...epson, label: '' };

describe('which display is the projector', () => {
  it('is the one whose name says so', () => {
    expect(findProjector([laptop, epson], {})).toBe(epson);
  });

  it('is not guessed, even when there is only one', () => {
    expect(findProjector([laptop, plain], {})).toBeNull();
    expect(findProjector([laptop], {})).toBeNull();
  });

  it('is the one chosen, wherever it has been moved to', () => {
    const chosen = chooseProjector(plain, [laptop, plain], {})!;
    const moved = { ...plain, left: -1920 };
    expect(findProjector([laptop, moved], readChosen(JSON.stringify(chosen)))).toBe(moved);
  });

  it('cannot be the Mac’s main display or a laptop’s own beside another', () => {
    expect(chooseProjector(laptop, [laptop, plain], {})).toBeNull();
    expect(chooseProjector({ ...laptop, isPrimary: false }, [laptop, plain], {})).toBeNull();
  });

  it('can be the only display, as when mirrored, but that one is not taken for it once there are two', () => {
    const chosen = chooseProjector(laptop, [laptop], {})!;
    expect(findProjector([laptop], chosen)).toBe(laptop);
    expect(findProjector([laptop, plain], chosen)).toBeNull();
  });

  it('is not known when two displays are alike', () => {
    const chosen = chooseProjector(plain, [laptop, plain], {})!;
    expect(findProjector([laptop, plain, { ...plain, left: 5000 }], chosen)).toBeNull();
  });

  it('is nothing when what was remembered cannot be read', () => {
    for (const kept of [null, '', 'null', '[]', '{"among":{"label":1}}']) expect(readChosen(kept)).toEqual({});
  });
});
