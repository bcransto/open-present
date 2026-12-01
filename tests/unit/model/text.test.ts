import { describe, expect, it } from 'vitest';
import { validateObject } from '../../../src/format';
import type { LessonObject, Page, TextObject } from '../../../src/format';
import {
  DEFAULT_TEXT_STYLE,
  TEXT_LINE_HEIGHT,
  cleanText,
  drawOrder,
  isBlank,
  keepOnPage,
  nextZ,
  placeTextBox,
  textStyleOf,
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
