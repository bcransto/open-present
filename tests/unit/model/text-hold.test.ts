import { describe, expect, it } from 'vitest';
import type { TextObject } from '../../../src/format';
import { textHold } from '../../../src/model/text-hold';

/** A box 306 wide and one line of 40 point text deep, at 100, 200. */
const box = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 100, y: 200, width: 306, text: 'Words', fontSize: 40, bold: false, italic: false, align: 'left', color: '#1c2530' } as TextObject;
const sized = (left: number, width: number) => ({ width: 306, height: 50, words: { left, width } });

describe('the part of a text box it is picked up by', () => {
  it('is where its words were measured to be, and as deep as the box', () => {
    expect(textHold(box, sized(0, 120))).toEqual({ left: 100, top: 200, width: 120, height: 50 });
    expect(textHold(box, sized(93, 120))).toEqual({ left: 193, top: 200, width: 120, height: 50 });
    expect(textHold(box, sized(186, 120))).toEqual({ left: 286, top: 200, width: 120, height: 50 });
  });

  it('is kept inside the box, where the spaces that hang at the end of a wrapped line are measured past its edge', () => {
    // A wrapped paragraph set to the right, as the page measures one: its lines reach five points past the box.
    expect(textHold(box, sized(20.7, 290.3))).toEqual({ left: 120.7, top: 200, width: 285.3, height: 50 });
    // Set to the left, they hang past the right edge. Set in the middle, past both.
    expect(textHold(box, sized(0, 311))).toEqual({ left: 100, top: 200, width: 306, height: 50 });
    expect(textHold(box, sized(-4, 314))).toEqual({ left: 100, top: 200, width: 306, height: 50 });
  });
});
