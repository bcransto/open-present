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

  /** The same box, with its lines set another way. */
  const set = (align: TextObject['align']): TextObject => ({ ...box, align });

  it('is no narrower than one line of the box is deep, so that a single letter can be hit', () => {
    // A line of 40 point text is 50 deep. A letter 12 across is held by a square that grows the way the words are set.
    expect(textHold(box, sized(0, 12))).toEqual({ left: 100, top: 200, width: 50, height: 50 });
    // Set in the middle, it grows both ways about the letter, whose middle is 153 across the box.
    expect(textHold(set('center'), sized(147, 12))).toEqual({ left: 228, top: 200, width: 50, height: 50 });
    // Set to the right, it grows to the left, and still ends where the letter does.
    expect(textHold(set('right'), sized(294, 12))).toEqual({ left: 356, top: 200, width: 50, height: 50 });
    // Words that are wider than that already are held as they are.
    expect(textHold(box, sized(0, 51))).toEqual({ left: 100, top: 200, width: 51, height: 50 });
  });

  it('stays inside the box when it is made wider at the box’s edge', () => {
    // Set in the middle but measured at the left edge, as nothing in the app sets it: it grows only to the right.
    expect(textHold(set('center'), sized(2, 12))).toEqual({ left: 100, top: 200, width: 50, height: 50 });
    expect(textHold(set('center'), sized(292, 12))).toEqual({ left: 356, top: 200, width: 50, height: 50 });
    // Set to the left but measured at the right edge: it reaches back from the edge.
    expect(textHold(box, sized(294, 12))).toEqual({ left: 356, top: 200, width: 50, height: 50 });
  });

  it('is never wider than the box: a box narrower than a line is deep is held by the whole of itself', () => {
    const narrow = (left: number, width: number) => ({ width: 30, height: 50, words: { left, width } });
    // One that hugs a single letter, and one given a narrow width.
    expect(textHold(box, narrow(0, 30))).toEqual({ left: 100, top: 200, width: 30, height: 50 });
    expect(textHold(set('right'), narrow(18, 12))).toEqual({ left: 100, top: 200, width: 30, height: 50 });
  });

  it('goes by the depth of one line, however many lines the box has', () => {
    const twoLines = { width: 306, height: 100, words: { left: 0, width: 12 } };
    expect(textHold(box, twoLines)).toEqual({ left: 100, top: 200, width: 50, height: 100 });
  });
});
