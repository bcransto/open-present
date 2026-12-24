import { describe, expect, it } from 'vitest';
import type { LessonObject, Page, ShapeObject } from '../../../src/format';
import { LessonDocument, addObject, blankLesson, boundsOf, edit, reachOf } from '../../../src/model';
import { measureText, run } from '../../helpers/editing';

/**
 * One rule says how far off its page an object may be while a lesson is
 * prepared: the rectangle it covers has to touch `reachOf`. A drag is cut
 * short by it. These are the other things that could carry an object past
 * it, each of which has to stop at it or bring the object back to it.
 *
 * The page is 612 by 792, so an object's left edge is at most 1224 across.
 */

const rect = (id: string, x: number, y: number, width: number, height: number, more: Partial<ShapeObject> = {}): ShapeObject => ({
  id, type: 'shape', layer: 'middle', z: Number(id.slice(1)), shape: 'rect', x, y, width, height, fill: '#d6ecf3', stroke: null, strokeWidth: 0, ...more,
});

function open(...objects: LessonObject[]): { doc: LessonDocument; page: () => Page } {
  const doc = new LessonDocument(blankLesson());
  for (const object of objects) doc.execute(addObject('p1', object, 'Add'));
  return { doc, page: () => doc.lesson.pages[0]! };
}

const cover = (page: Page, id: string) => boundsOf(page.objects.find((object) => object.id === id)!, page, measureText)!;

/** True if a rectangle touches the reach of a page, to a hundredth. */
function isWithinReach(page: Page, id: string): boolean {
  const reach = reachOf(page.size);
  const { left, top, width, height } = cover(page, id);
  const spare = 0.011;
  return left <= reach.left + reach.width + spare && left + width >= reach.left - spare && top <= reach.top + reach.height + spare && top + height >= reach.top - spare;
}

describe('lining objects up', () => {
  it('takes none of them further off the page than a drag would', () => {
    // A wide box dragged as far right as it goes, and a small one on the page. Lined up by their right edges, the small one would be at 1874.
    const { doc, page } = open(rect('o1', 1224, 100, 700, 50), rect('o2', 300, 300, 50, 50));
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'right', measureText));
    expect(cover(page(), 'o2').left).toBe(1224);
    expect(cover(page(), 'o1').left).toBe(1224);
  });

  it('by their bottoms, the same way down the page', () => {
    const { doc, page } = open(rect('o1', 100, 1584, 50, 900), rect('o2', 300, 300, 50, 50));
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'bottom', measureText));
    expect(cover(page(), 'o2').top).toBe(1584);
  });

  it('is as it was for objects that stay within reach', () => {
    const { doc, page } = open(rect('o1', 700, 100, 200, 50), rect('o2', 300, 300, 50, 50));
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'right', measureText));
    expect(cover(page(), 'o2').left).toBe(850);
  });
});

describe('spacing objects out', () => {
  it('takes none of them further off the page than a drag would', () => {
    // Two at the far right with a small one on the page between the ends: spread evenly, the middle one lands past the limit.
    const { doc, page } = open(rect('o1', -700, 100, 100, 50), rect('o2', 1224, 100, 2000, 50), rect('o3', 1200, 300, 50, 50));
    const command = edit.distributeObjects(page(), ['o1', 'o2', 'o3'], 'horizontal', measureText);
    if (command) doc.execute(command);
    for (const id of ['o1', 'o2', 'o3']) expect(isWithinReach(page(), id), id).toBe(true);
  });
});

describe('a handle of a turned object', () => {
  it('leaves the object within reach, wherever the handle is dragged to', () => {
    // A long thin box turned 45 degrees, at the limit. Its left handle dragged far down and right shortens it from the left,
    // which carries what it covers to the right.
    const { doc, page } = open(rect('o1', 1100, 300, 400, 20, { rotation: 45 }));
    const [dx] = [1224 - cover(page(), 'o1').left];
    doc.execute(edit.moveObjects(page(), ['o1'], dx, 0, measureText)!);
    expect(cover(page(), 'o1').left).toBeCloseTo(1224, 1);

    const turned = page().objects[0]!;
    const command = edit.resizeObject(page(), turned, 'left', [5000, 5000], false, measureText);
    if (command) doc.execute(command);
    expect(cover(page(), 'o1').left).toBeLessThanOrEqual(1224.011);
    expect(isWithinReach(page(), 'o1')).toBe(true);
  });
});

describe('a place or a size typed for an object', () => {
  it('is taken as far as an object may be from its page, and no further', () => {
    const { doc, page } = open(rect('o1', 100, 100, 120, 50));
    run(doc, edit.setFrameField(page(), page().objects[0]!, 'x', 99999, measureText));
    expect(page().objects[0]).toMatchObject({ x: 1224, y: 100 });
    run(doc, edit.setFrameField(page(), page().objects[0]!, 'y', -99999, measureText));
    expect(page().objects[0]).toMatchObject({ x: 1224, y: -842 });
    run(doc, edit.setFrameField(page(), page().objects[0]!, 'x', -5000, measureText));
    expect(page().objects[0]).toMatchObject({ x: -732, y: -842 });
  });

  it('is taken as typed anywhere within that', () => {
    const { doc, page } = open(rect('o1', 100, 100, 120, 50));
    run(doc, edit.setFrameField(page(), page().objects[0]!, 'x', -700, measureText));
    run(doc, edit.setFrameField(page(), page().objects[0]!, 'width', 3000, measureText));
    expect(page().objects[0]).toMatchObject({ x: -700, y: 100, width: 3000 });
  });
});
