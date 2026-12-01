import { describe, expect, it } from 'vitest';
import type { LessonObject, Page, TextObject } from '../../../src/format';
import { alignMoves, boundsOf, distributeMoves, measure, movePatch } from '../../../src/model';
import type { TextMeasurer } from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';

/**
 * Stands in for the screen, which is the only thing that can say how big text
 * is drawn. Here every letter is half its font size wide, a box that hugs its
 * words is as wide as they are, and a line is 1.25 times the font size tall.
 */
const measureText: TextMeasurer = (text: TextObject, pageWidth) => {
  const letter = text.fontSize / 2;
  const longest = Math.max(...text.text.split('\n').map((line) => line.length)) * letter;
  const width = text.autoWidth ? Math.min(longest, pageWidth - text.x) : text.width;
  const lines = text.text.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil((line.length * letter) / width)), 0);
  return { width, height: lines * text.fontSize * 1.25 };
};

async function firstPage(): Promise<Page> {
  return (await allObjectsLessonFile()).lesson.pages[0]!;
}

const byId = (page: Page, id: string): LessonObject => page.objects.find((object) => object.id === id)!;

describe('the box an object covers, worked out with no screen', () => {
  it('is a rectangle or an ellipse as it is stored', async () => {
    const page = await firstPage();
    expect(boundsOf(byId(page, 'o1'), page, measureText)).toEqual({ left: 90, top: 110, width: 430, height: 60 });
    expect(boundsOf(byId(page, 'o7'), page, measureText)).toEqual({ left: 320, top: 400, width: 170, height: 90 });
  });

  it('is the space between a line’s two ends, whichever way it runs', async () => {
    const page = await firstPage();
    // Drawn up and to the left from (290, 520).
    expect(boundsOf(byId(page, 'o8'), page, measureText)).toEqual({ left: 100, top: 410, width: 190, height: 110 });
  });

  it('is a stroke’s points with half its width all round', async () => {
    const page = await firstPage();
    // Three points along y = 136 or 137, drawn 14 wide.
    expect(boundsOf(byId(page, 'o11'), page, measureText)).toEqual({ left: 93, top: 129, width: 210, height: 15 });
  });

  it('is a text box’s own corner, with the size it is measured to be', async () => {
    const page = await firstPage();
    // Wraps at its width of 190. Two lines of 16 point text.
    expect(boundsOf(byId(page, 'o4'), page, measureText)).toEqual({ left: 320, top: 200, width: 190, height: 40 });
    // Hugs its 14 letters of 28 point text, whatever width was last saved for it.
    expect(boundsOf(byId(page, 'o2'), page, measureText)).toEqual({ left: 100, top: 122, width: 196, height: 35 });
  });

  it('asks for text to be measured, and for nothing else', async () => {
    const page = await firstPage();
    const asked: string[] = [];
    const counting: TextMeasurer = (text, pageWidth) => {
      asked.push(text.id);
      return measureText(text, pageWidth);
    };
    for (const object of page.objects) boundsOf(object, page, counting);
    expect(asked).toEqual(page.objects.filter((object) => object.type === 'text').map((object) => object.id));
  });

  it('is unknown for a kind of object from a newer build', async () => {
    const page = await firstPage();
    const star = { id: 'o99', type: 'star', layer: 'middle', z: 0 } as LessonObject;
    expect(boundsOf(star, page, measureText)).toBeNull();
    expect(measure([byId(page, 'o1'), star], page, measureText).map((item) => item.id)).toEqual(['o1']);
  });
});

describe('lining objects up and spacing them out, with no screen', () => {
  /** Where each object is after the moves, as it would be saved. */
  function after(page: Page, ids: string[], moves: ReturnType<typeof alignMoves>): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const id of ids) {
      const move = moves.find((candidate) => candidate.id === id);
      const object = byId(page, id);
      const moved = move ? ({ ...object, ...movePatch(object, move.dx, move.dy) } as LessonObject) : object;
      result[id] = boundsOf(moved, page, measureText);
    }
    return result;
  }

  it('lines up a text box, a shape and a stroke of ink by their left edges', async () => {
    const page = await firstPage();
    const ids = ['o4', 'o7', 'o10'];
    const selected = ids.map((id) => byId(page, id));
    const moves = alignMoves(measure(selected, page, measureText), 'left');

    // The stroke starts furthest left, at 98, so it stays and the others come to it.
    expect(moves.map((move) => move.id).sort()).toEqual(['o4', 'o7']);
    const now = after(page, ids, moves) as Record<string, { left: number }>;
    expect(ids.map((id) => now[id]!.left)).toEqual([98, 98, 98]);
  });

  it('lines up by the middle using each object’s measured height', async () => {
    const page = await firstPage();
    const ids = ['o5', 'o6'];
    const moves = alignMoves(measure(ids.map((id) => byId(page, id)), page, measureText), 'middle');
    const now = after(page, ids, moves) as Record<string, { top: number; height: number }>;
    const middles = ids.map((id) => now[id]!.top + now[id]!.height / 2);
    expect(middles[0]).toBeCloseTo(middles[1]!, 2);
  });

  it('spaces three objects out evenly, leaving the two at the ends where they are', async () => {
    const page = await firstPage();
    const ids = ['o1', 'o5', 'o9'];
    const moves = distributeMoves(measure(ids.map((id) => byId(page, id)), page, measureText), 'vertical');

    expect(moves.map((move) => move.id)).toEqual(['o5']);
    const now = after(page, ids, moves) as Record<string, { top: number; height: number }>;
    const gapAbove = now.o5!.top - (now.o1!.top + now.o1!.height);
    const gapBelow = now.o9!.top - (now.o5!.top + now.o5!.height);
    expect(gapAbove).toBeCloseTo(gapBelow, 2);
  });
});
