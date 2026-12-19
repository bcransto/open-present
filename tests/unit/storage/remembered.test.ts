import { describe, expect, it } from 'vitest';
import { DEFAULT_ERASER, DEFAULT_PENS } from '../../../src/model';
import { BOTH_PANELS } from '../../../src/panels';
import { eraserAsLeft, panelsAsLeft, pensAsLeft, rememberEraser, rememberPanels, rememberPens, rememberRevealer, revealerWasOn } from '../../../src/storage/remembered';
import type { KeptOnThisMac } from '../../../src/storage/remembered';

/** A stand-in for the browser's local storage, which shows what is in it. */
function storage(held: Record<string, string> = {}): KeptOnThisMac & { held: Record<string, string> } {
  return {
    held,
    getItem: (key) => held[key] ?? null,
    setItem: (key, value) => {
      held[key] = value;
    },
    removeItem: (key) => {
      delete held[key];
    },
  };
}

/** What the browser does when a page may not use its storage at all: even reaching for it throws. */
const refused = (): KeptOnThisMac => {
  throw new Error('The operation is insecure.');
};

describe('whether the revealer is on, as remembered on this Mac', () => {
  it('is off when nothing has been remembered', () => {
    expect(revealerWasOn(() => storage())).toBe(false);
  });

  it('is on once it has been turned on, and off again once it has been turned off', () => {
    const kept = storage();
    rememberRevealer(true, () => kept);
    expect(revealerWasOn(() => kept)).toBe(true);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });

    rememberRevealer(false, () => kept);
    expect(revealerWasOn(() => kept)).toBe(false);
    // Off leaves nothing behind.
    expect(kept.held).toEqual({});
  });

  it('leaves whatever else is kept there alone', () => {
    const kept = storage({ 'openpresent.window': 'w1' });
    rememberRevealer(true, () => kept);
    rememberRevealer(false, () => kept);
    expect(kept.held).toEqual({ 'openpresent.window': 'w1' });
  });

  it('is off for anything remembered that is not what this app writes', () => {
    for (const value of ['', 'ON', 'true', '1', 'off', '{"on":true}', ' on']) {
      expect(revealerWasOn(() => storage({ 'openpresent.revealer': value })), JSON.stringify(value)).toBe(false);
    }
  });

  it('is off, and says nothing, when the browser will not let its storage be used', () => {
    expect(revealerWasOn(refused)).toBe(false);
    expect(() => rememberRevealer(true, refused)).not.toThrow();
    expect(() => rememberRevealer(false, refused)).not.toThrow();
  });

  it('is off, and says nothing, when the storage is there and reading or writing it fails', () => {
    const broken: KeptOnThisMac = {
      getItem: () => {
        throw new Error('The storage could not be read.');
      },
      setItem: () => {
        throw new Error('The quota has been exceeded.');
      },
      removeItem: () => {
        throw new Error('The storage could not be written.');
      },
    };
    expect(revealerWasOn(() => broken)).toBe(false);
    expect(() => rememberRevealer(true, () => broken)).not.toThrow();
    expect(() => rememberRevealer(false, () => broken)).not.toThrow();
  });
});

describe('what each pen draws with, as remembered on this Mac', () => {
  it('is the pen every lesson starts with when nothing has been remembered', () => {
    expect(pensAsLeft(() => storage())).toEqual(DEFAULT_PENS);
  });

  it('is what was remembered, each holder with its own', () => {
    const kept = storage();
    const pens = { ...DEFAULT_PENS, 'epson-2': { color: '#c0392b', width: 6 } };
    rememberPens(pens, () => kept);
    expect(pensAsLeft(() => kept)).toEqual(pens);
  });

  it('starts as new for a holder whose kept style is not one the pen has, as an older version might have left, and keeps the rest', () => {
    const kept = storage({
      'openpresent.pens': JSON.stringify({
        hand: { color: '#6b3fa0', width: 3 },
        'epson-1': { color: '#c0392b', width: 2 },
        'epson-2': { color: '#C0392B', width: 3 },
        'epson-3': { color: '#1e7b34', width: 14 },
      }),
    });
    expect(pensAsLeft(() => kept)).toEqual({ ...DEFAULT_PENS, 'epson-3': { color: '#1e7b34', width: 14 } });
  });

  it('starts as new for a holder whose kept style cannot be read, and keeps the rest', () => {
    const kept = storage({
      'openpresent.pens': JSON.stringify({ hand: { color: '#0b6e8f', width: 1.5 }, 'epson-1': { color: 7, width: 3 }, 'epson-2': { color: '#000', width: -1 } }),
    });
    expect(pensAsLeft(() => kept)).toEqual({ hand: { color: '#0b6e8f', width: 1.5 } });
    expect(pensAsLeft(() => storage({ 'openpresent.pens': 'not json' }))).toEqual(DEFAULT_PENS);
    expect(pensAsLeft(() => storage({ 'openpresent.pens': 'null' }))).toEqual(DEFAULT_PENS);
  });

  it('does without the browser’s storage where a page may not use it', () => {
    expect(pensAsLeft(refused)).toEqual(DEFAULT_PENS);
    expect(() => rememberPens(DEFAULT_PENS, refused)).not.toThrow();
  });
});

describe('the eraser’s size, as remembered on this Mac', () => {
  it('is the one it starts at when nothing has been remembered', () => {
    expect(eraserAsLeft(() => storage())).toBe(DEFAULT_ERASER);
  });

  it('is what was remembered, and leaves whatever else is kept there alone', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    rememberEraser(24, () => kept);
    expect(eraserAsLeft(() => kept)).toBe(24);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on', 'openpresent.eraser': '24' });
  });

  it('is the one it starts at when what was kept is not a size the eraser has, or cannot be read', () => {
    for (const held of ['7', '"10"', 'big', 'null', '']) expect(eraserAsLeft(() => storage({ 'openpresent.eraser': held })), held).toBe(DEFAULT_ERASER);
  });

  it('does without the browser’s storage where a page may not use it', () => {
    expect(eraserAsLeft(refused)).toBe(DEFAULT_ERASER);
    expect(() => rememberEraser(4, refused)).not.toThrow();
  });
});

describe('which side panels show, as remembered on this Mac', () => {
  it('is both when nothing has been remembered', () => {
    expect(panelsAsLeft(() => storage())).toEqual(BOTH_PANELS);
  });

  it('is what was remembered, each side by itself', () => {
    const kept = storage();
    rememberPanels({ left: false, right: true }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: false, right: true });
    expect(kept.held).toEqual({ 'openpresent.panels': '["left"]' });

    rememberPanels({ left: false, right: false }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: false, right: false });

    rememberPanels({ left: true, right: false }, () => kept);
    expect(panelsAsLeft(() => kept)).toEqual({ left: true, right: false });
  });

  it('leaves nothing behind once both show again, and leaves whatever else is kept there alone', () => {
    const kept = storage({ 'openpresent.revealer': 'on' });
    rememberPanels({ left: false, right: false }, () => kept);
    rememberPanels(BOTH_PANELS, () => kept);
    expect(kept.held).toEqual({ 'openpresent.revealer': 'on' });
  });

  it('shows a panel unless what was remembered says plainly that it is hidden', () => {
    for (const value of ['', 'not json', 'null', '"left"', '{"left":false}', '[7, "LEFT", "middle"]']) {
      expect(panelsAsLeft(() => storage({ 'openpresent.panels': value })), value).toEqual(BOTH_PANELS);
    }
    expect(panelsAsLeft(() => storage({ 'openpresent.panels': '["right", 7, "right"]' }))).toEqual({ left: true, right: false });
  });

  it('does without the browser’s storage where a page may not use it', () => {
    expect(panelsAsLeft(refused)).toEqual(BOTH_PANELS);
    expect(() => rememberPanels({ left: false, right: false }, refused)).not.toThrow();
    expect(() => rememberPanels(BOTH_PANELS, refused)).not.toThrow();
  });
});
