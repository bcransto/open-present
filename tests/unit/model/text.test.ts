import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { LessonObject, Page, TextObject } from '../../../src/format';
import {
  DEFAULT_TEXT_BOX_SHARE,
  DEFAULT_TEXT_STYLE,
  LARGEST_TEXT_SIZE,
  SMALLEST_TEXT_SIZE,
  TEXT_BOX_SHARES,
  TEXT_SIZE_STEP,
  TEXT_LINE_HEIGHT,
  cleanText,
  drawOrder,
  isBlank,
  keepOnPage,
  newTextBoxWidth,
  nextZ,
  placeTextBox,
  textSizeFrom,
  textStyleOf,
  textStyleRefused,
} from '../../../src/model';
import { sampleLesson } from '../../helpers/sample';

const LETTER = [612, 792] as const;

describe('cleanText', () => {
  it('keeps line breaks inside the text', () => {
    expect(cleanText('Kinetic\nenergy')).toBe('Kinetic\nenergy');
    expect(cleanText('a\n\nb')).toBe('a\n\nb');
  });

  it('drops empty lines at the end, which typing leaves behind', () => {
    expect(cleanText('Kinetic energy\n')).toBe('Kinetic energy');
    expect(cleanText('Kinetic energy\n\n\n')).toBe('Kinetic energy');
  });

  it('keeps spaces, including leading ones', () => {
    expect(cleanText('  indented  ')).toBe('  indented  ');
  });

  it('uses one kind of line break', () => {
    expect(cleanText('a\r\nb\rc')).toBe('a\nb\nc');
  });
});

describe('isBlank', () => {
  it('is true for nothing, spaces and empty lines', () => {
    expect(isBlank('')).toBe(true);
    expect(isBlank('   ')).toBe(true);
    expect(isBlank('\n \n\t')).toBe(true);
  });

  it('is false once there is anything to see', () => {
    expect(isBlank('a')).toBe(false);
    expect(isBlank('  .  ')).toBe(false);
  });
});

describe('keepOnPage', () => {
  it('leaves a point on the page alone', () => {
    expect(keepOnPage(72, 140, LETTER)).toEqual([72, 140]);
  });

  it('pulls a point back from beyond any edge', () => {
    expect(keepOnPage(-50, -1, LETTER)).toEqual([0, 0]);
    expect(keepOnPage(5000, 5000, LETTER)).toEqual([602, 782]);
  });
});

describe('placeTextBox', () => {
  it('starts the box at the click, with its first line centred on it', () => {
    const [x, y] = placeTextBox([100, 200], 20, LETTER);
    expect(x).toBe(100);
    expect(y).toBe(200 - (20 * TEXT_LINE_HEIGHT) / 2);
  });

  it('keeps the box on the page for a click at the very top or bottom', () => {
    expect(placeTextBox([100, 2], 40, LETTER)).toEqual([100, 0]);
    expect(placeTextBox([611, 791], 18, LETTER)).toEqual([602, 779.75]);
  });

  it('puts the box on the hundredths of a point, wherever on the screen the click fell', () => {
    expect(placeTextBox([75.74697580645162, 43.714285714285715], 18, LETTER)).toEqual([75.75, 32.46]);
  });
});

describe('the width of a new text box', () => {
  it('is half the width of its page, whatever size the page is', () => {
    expect(newTextBoxWidth(612, 72)).toBe(306);
    expect(newTextBoxWidth(792, 72)).toBe(396);
    expect(newTextBoxWidth(960, 72)).toBe(480);
    expect(newTextBoxWidth(500, 0)).toBe(250);
  });

  it('stops at the right edge of the page for a box that starts too near it for that', () => {
    expect(newTextBoxWidth(612, 306)).toBe(306);
    expect(newTextBoxWidth(612, 400)).toBe(212);
    expect(newTextBoxWidth(612, 590)).toBe(22);
  });

  it('is never narrower than a text box can be made, even for a box that starts beyond the page', () => {
    // A click is kept ten points inside the right edge, which is as narrow as a text box goes.
    expect(newTextBoxWidth(612, 602)).toBe(10);
    expect(newTextBoxWidth(612, 608)).toBe(10);
    expect(newTextBoxWidth(612, 700)).toBe(10);
  });

  it('is on the hundredths of a point', () => {
    expect(newTextBoxWidth(500.25, 0)).toBe(250.13);
    expect(newTextBoxWidth(612, 400.337)).toBe(211.66);
  });

  it('is the share of its page it is given, one of the shares there are, with the same edges', () => {
    expect(newTextBoxWidth(612, 72, 0.25)).toBe(153);
    expect(newTextBoxWidth(612, 72, 0.75)).toBe(459);
    expect(newTextBoxWidth(612, 72, 0.5)).toBe(newTextBoxWidth(612, 72));
    // The whole page's width is as far as its right edge, from wherever the box starts.
    expect(newTextBoxWidth(612, 72, 1)).toBe(540);
    expect(newTextBoxWidth(612, 700, 1)).toBe(10);
    expect(newTextBoxWidth(500.25, 0, 0.25)).toBe(125.06);
  });
});

describe('the shares of its page a new text box can be', () => {
  it('are a quarter, a half, three quarters and all of it, and half is the one given when none is', () => {
    expect(TEXT_BOX_SHARES.map(({ value }) => value)).toEqual([0.25, 0.5, 0.75, 1]);
    expect(DEFAULT_TEXT_BOX_SHARE).toBe(0.5);
    expect(newTextBoxWidth(612, 0)).toBe(newTextBoxWidth(612, 0, DEFAULT_TEXT_BOX_SHARE));
  });
});

describe('text style', () => {
  it('has a default that makes a valid text box', () => {
    const box: TextObject = {
      id: 'o1',
      type: 'text',
      layer: 'middle',
      z: 0,
      x: 0,
      y: 0,
      width: 10,
      autoWidth: true,
      text: 'a',
      ...DEFAULT_TEXT_STYLE,
    };
    expect(validateObject(box)).toMatchObject({ ok: true });
  });

  it('is read from a text box, and nothing else is', () => {
    const box = sampleLesson().pages[0]!.objects[0] as TextObject;
    expect(textStyleOf(box)).toEqual({
      fontSize: 18,
      bold: true,
      italic: false,
      align: 'left',
      color: '#1c2530',
    });
  });
});

describe('drawOrder', () => {
  const object = (id: string, layer: LessonObject['layer'], z: number): LessonObject => ({ id, type: 'note', layer, z });

  it('draws Base first, then Middle, then Upper', () => {
    const objects = [object('u', 'upper', 0), object('b', 'base', 0), object('m', 'middle', 0)];
    expect(drawOrder(objects).map((o) => o.id)).toEqual(['b', 'm', 'u']);
  });

  it('draws a higher z on top within a layer, whatever the layer below holds', () => {
    const objects = [object('m2', 'middle', 2), object('b9', 'base', 9), object('m1', 'middle', 1)];
    expect(drawOrder(objects).map((o) => o.id)).toEqual(['b9', 'm1', 'm2']);
  });

  it('keeps file order for objects with the same z', () => {
    const objects = [object('first', 'middle', 0), object('second', 'middle', 0), object('third', 'middle', 0)];
    expect(drawOrder(objects).map((o) => o.id)).toEqual(['first', 'second', 'third']);
  });

  it('leaves the page’s own list as it was', () => {
    const objects = [object('u', 'upper', 0), object('b', 'base', 0)];
    drawOrder(objects);
    expect(objects.map((o) => o.id)).toEqual(['u', 'b']);
  });
});

describe('nextZ', () => {
  const page: Page = sampleLesson().pages[0]!;

  it('is one above the highest z in the layer', () => {
    expect(nextZ(page, 'middle')).toBe(2);
    expect(nextZ(page, 'upper')).toBe(1);
  });

  it('is 0 for an empty layer', () => {
    expect(nextZ(page, 'base')).toBe(0);
  });
});

describe('textSizeFrom', () => {
  it('gives a typed size as a whole number of points', () => {
    expect(textSizeFrom(18)).toBe(18);
    expect(textSizeFrom(17.6)).toBe(18);
    expect(textSizeFrom(17.4)).toBe(17);
  });

  it('keeps a size from the smallest text can be to the largest', () => {
    expect([SMALLEST_TEXT_SIZE, LARGEST_TEXT_SIZE, TEXT_SIZE_STEP]).toEqual([4, 400, 1]);
    expect(textSizeFrom(1)).toBe(4);
    expect(textSizeFrom(-30)).toBe(4);
    expect(textSizeFrom(3.6)).toBe(4);
    expect(textSizeFrom(9999)).toBe(400);
    expect(textSizeFrom(400.4)).toBe(400);
  });
});

describe('textStyleRefused', () => {
  it('refuses bold, italic or underlining given as anything but true or false, and takes either of those', () => {
    for (const mark of ['bold', 'italic', 'underline'] as const) {
      for (const given of ['yes', 0, 1, null, undefined]) expect(textStyleRefused({ [mark]: given }), `${mark} ${String(given)}`).toBe(`${mark} must be true or false.`);
      for (const given of [true, false]) expect(textStyleRefused({ [mark]: given })).toBeNull();
    }
  });

  it('refuses nothing the text controls give', () => {
    expect(textStyleRefused(DEFAULT_TEXT_STYLE)).toBeNull();
    expect(textStyleRefused({})).toBeNull();
    expect(textStyleRefused({ bold: true, italic: true, align: 'right' })).toBeNull();
    for (const typed of [-5, 0, 3.9, 4, 17.5, 18, 399.6, 400, 5000]) expect(textStyleRefused({ fontSize: textSizeFrom(typed) })).toBeNull();
    expect(textStyleRefused({ color: '#c0392b' })).toBeNull();
  });

  it('refuses a size the size field never gives, and says which sizes it does', () => {
    const sizes = 'fontSize must be a whole number from 4 to 400, which are the sizes the app makes text.';
    for (const fontSize of [3, 401, 500, 17.6, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, '18', null]) expect(textStyleRefused({ fontSize })).toBe(sizes);
  });

  it('refuses a colour no colour control gives, and says what one is', () => {
    const colours = 'color must be a color as the app gives one: # and six hex digits in small letters, such as #c0392b.';
    for (const color of ['#C0392B', '#c0392b80', 'red', null]) expect(textStyleRefused({ color })).toBe(colours);
  });
});
