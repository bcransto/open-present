import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import { FILL_COLOURS, HIGHLIGHTER_COLOURS, PEN_COLOURS, STRONG_COLOURS, isPickedColour } from '../../../src/model';

describe('isPickedColour', () => {
  it('is true of every swatch the colour controls show', () => {
    expect(STRONG_COLOURS.map((colour) => colour.value).filter((value) => !isPickedColour(value))).toEqual([]);
    expect(FILL_COLOURS.map((colour) => colour.value).filter((value) => !isPickedColour(value))).toEqual([]);
  });

  it('is true of # and six hex digits in small letters, which is what Another colour hands over', () => {
    expect(isPickedColour('#000000')).toBe(true);
    expect(isPickedColour('#ab12cd')).toBe(true);
  });

  it('is false of what a file can hold and the controls never give: capitals, and a see-through colour', () => {
    const text = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 0, y: 0, width: 100, text: 'a', fontSize: 18, bold: false, italic: false, align: 'left' };
    for (const color of ['#AB12CD', '#ab12cd80']) {
      expect(validateObject({ ...text, color })).toMatchObject({ ok: true });
      expect(isPickedColour(color)).toBe(false);
    }
    // The highlighter's colours are see-through. They are its own, and no colour control gives one.
    expect(HIGHLIGHTER_COLOURS.some((colour) => isPickedColour(colour.value))).toBe(false);
    expect(PEN_COLOURS.every((colour) => isPickedColour(colour.value))).toBe(true);
  });

  it('is false of anything that is no colour at all', () => {
    for (const value of ['red', '#abc', 'ab12cd', '#ab12cg', '', null, undefined, 0xab12cd]) expect(isPickedColour(value)).toBe(false);
  });
});
