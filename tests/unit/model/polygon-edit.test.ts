import { describe, expect, it } from 'vitest';
import type { AssetMap, LessonObject, Page, PolygonObject, ShapeObject, TextObject } from '../../../src/format';
import { parseClip, serializeClip } from '../../../src/format';
import { LessonDocument, blankLesson, boxSelection, edit, paintOf, regularPolygon, handlesOf, hiddenOn, keepsProportions, selectableOn } from '../../../src/model';
import type { Handle } from '../../../src/model';
import { outlineOf } from '../../../src/model/kinds';
import { measureText, run } from '../../helpers/editing';

const noFiles: AssetMap = new Map();

/**
 * A polygon, carried by the editing actions that carry a rectangle. None of
 * them knows what a polygon is: each asks the table of kinds.
 */

/** A triangle with a right angle at its bottom-left, in a box 200 points by 150 with its corner at 40, 60. */
const triangle: PolygonObject = { id: 'o1', type: 'polygon', layer: 'middle', z: 0, points: [[40, 60], [240, 210], [40, 210]], fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2 };
const box: ShapeObject = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 300, y: 400, width: 100, height: 50, fill: null, stroke: '#1c2530', strokeWidth: 1 };

/** A blank Letter page with a triangle `o1` and a rectangle `o2` on it. */
function open(): { doc: LessonDocument; page: () => Page } {
  const file = blankLesson();
  file.lesson.pages[0]!.objects = [triangle, box];
  const doc = new LessonDocument(file);
  return { doc, page: () => doc.lesson.pages[0]! };
}

const byId = <T extends LessonObject = PolygonObject>(page: Page, id: string): T => page.objects.find((object) => object.id === id) as T;
const ids = (doc: LessonDocument): (() => string) => () => doc.newId('o');
const movedBy = (dx: number, dy: number): Array<[number, number]> => triangle.points.map(([x, y]) => [x + dx, y + dy]);

describe('a polygon, carried by the editing actions', () => {
  it('is selected on the page, moved as a drag or the arrow keys move it, and kept within reach of the page', () => {
    const { doc, page } = open();
    expect(selectableOn(page(), 'kept')).toEqual(['o1', 'o2']);
    run(doc, edit.moveObjects(page(), ['o1'], 12.345, -7, measureText));
    expect(byId(page(), 'o1').points).toEqual([[52.35, 53], [252.35, 203], [52.35, 203]]);
    // It goes off the page, and the box around its corners no further than a page's width clear of it.
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    expect(byId(page(), 'o1').points[0]).toEqual([1224, 53]);
  });

  it('is selected by a box that touches the box around its corners, even its empty half', () => {
    const { page } = open();
    expect(boxSelection(page(), { left: 200, top: 62, width: 20, height: 5 }, measureText, 'kept')).toEqual(['o1']);
    expect(boxSelection(page(), { left: 245, top: 62, width: 20, height: 5 }, measureText, 'kept')).toEqual([]);
  });

  it('stays where it is while it is locked, and is left out of what the page offers to select', () => {
    const { doc, page } = open();
    run(doc, edit.setLocked(page(), ['o1'], true));
    expect(edit.moveObjects(page(), ['o1'], 10, 10, measureText)).toBeNull();
    expect(edit.deleteObjects(page(), ['o1'])).toBeNull();
    expect(edit.turnObject(page(), byId(page(), 'o1'), 30, measureText)).toBeNull();
    expect(edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText)).toBeNull();
    expect(selectableOn(page(), 'kept')).toEqual(['o2']);
    run(doc, edit.moveObjects(page(), ['o1'], 10, 10, measureText, 'ignored'));
    expect(byId(page(), 'o1').points).toEqual(movedBy(10, 10));
  });

  it('starts hidden, and is shown by a button, or is the button', () => {
    const { doc, page } = open();
    run(doc, edit.setStartsHidden(page(), 'o1', true));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o2'), 'o1', true));
    expect(hiddenOn(page(), new Map())).toEqual(new Set(['o1']));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o1'), 'o2', true));
    expect(byId(page(), 'o1').onTap).toEqual({ toggle: ['o2'] });
  });

  it('goes to another layer, and up and down within one', () => {
    const { doc, page } = open();
    run(doc, edit.sendToLayer(page(), ['o1'], 'base'));
    expect(byId(page(), 'o1').layer).toBe('base');
    run(doc, edit.sendToLayer(page(), ['o1'], 'middle'));
    expect(byId(page(), 'o1').z).toBeGreaterThan(byId<ShapeObject>(page(), 'o2').z);
    run(doc, edit.shiftObjects(page(), ['o1'], 'back'));
    expect(byId(page(), 'o1').z).toBeLessThan(byId<ShapeObject>(page(), 'o2').z);
  });

  it('is lined up with other objects by the box around its corners', () => {
    const { doc, page } = open();
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'right', measureText));
    expect(byId(page(), 'o1').points).toEqual(movedBy(160, 0));
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'top', measureText));
    expect(byId<ShapeObject>(page(), 'o2').y).toBe(60);
  });

  it('is grouped with other objects, and ungrouped', () => {
    const { doc, page } = open();
    run(doc, edit.groupObjects(page(), ['o1', 'o2'], () => doc.newId('g')));
    expect(byId(page(), 'o1').group).toBe('g1');
    expect(byId<ShapeObject>(page(), 'o2').group).toBe('g1');
    run(doc, edit.ungroupObjects(page(), ['o1']));
    expect(byId(page(), 'o1')).toEqual(triangle);
  });

  it('is copied and pasted, duplicated and dragged as a copy, corner for corner', () => {
    const { doc, page } = open();
    const clip = edit.copyObjects(page(), ['o1'], noFiles)!;
    run(doc, edit.pasteObjects(page(), clip, ids(doc), measureText));
    // On the page it came from, a copy lands ten points down and to the right.
    expect(byId(page(), 'o3')).toEqual({ ...triangle, id: 'o3', z: 2, points: movedBy(10, 10) });

    run(doc, edit.duplicateObjects(page(), ['o1'], ids(doc), measureText));
    expect(byId(page(), 'o4').points).toEqual(movedBy(20, 20));

    run(doc, edit.dragCopies(page(), ['o1'], 100, 200, ids(doc), measureText));
    expect(byId(page(), 'o5')).toMatchObject({ points: movedBy(100, 200), fill: triangle.fill, stroke: triangle.stroke, strokeWidth: 2 });
  });

  it('is copied to another lesson as it is, turned and all, and lands where it was', () => {
    const { doc, page } = open();
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 40, measureText));
    // As it crosses to another window: as text.
    const text = serializeClip(edit.copyObjects(page(), ['o1'], doc.assets)!);

    const second = new LessonDocument(blankLesson());
    const read = parseClip(text);
    if (!read.ok) throw new Error(read.why);
    run(second, edit.pasteObjects(second.lesson.pages[0]!, read.clip, () => second.newId('o'), measureText));
    expect(second.lesson.pages[0]!.objects).toEqual([{ ...triangle, rotation: 40 }]);
  });

  it('is cut and deleted, and taken off the button that showed it', () => {
    const { doc, page } = open();
    run(doc, edit.setTapTarget(page(), byId(page(), 'o2'), 'o1', true));
    const cut = edit.cutObjects(page(), ['o1'], noFiles)!;
    run(doc, cut.command);
    expect(page().objects.map((object) => object.id)).toEqual(['o2']);
    expect(byId<ShapeObject>(page(), 'o2').onTap).toEqual({ toggle: [] });
    run(doc, edit.pasteObjects(page(), cut.clip, ids(doc), measureText));
    // Back where it was cut from.
    expect(byId(page(), 'o3').points).toEqual(triangle.points);
    run(doc, edit.deleteObjects(page(), ['o3']));
    expect(page().objects.map((object) => object.id)).toEqual(['o2']);
  });

  it('is dragged while teaching, which keeps where it was prepared, and goes back when the page is reset', () => {
    const { doc, page } = open();
    run(doc, edit.moveInClass(page(), ['o1'], 30, -10, measureText, new Set()));
    expect(byId(page(), 'o1')).toMatchObject({ points: triangle.points, movedInClass: [30, -10] });
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o1')).toEqual(triangle);
  });

  it('is turned by its handle or to a typed angle, about its middle, with its corners left as they were', () => {
    const { doc, page } = open();
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 33.33, measureText));
    expect(byId(page(), 'o1')).toEqual({ ...triangle, rotation: 33.33 });
    expect(doc.undoLabel).toBe('Turn');
    run(doc, edit.setAngle(page(), byId(page(), 'o1'), -30, measureText));
    expect(byId(page(), 'o1')).toEqual({ ...triangle, rotation: 330 });
    run(doc, edit.setAngle(page(), byId(page(), 'o1'), 0, measureText));
    expect(byId(page(), 'o1')).toEqual(triangle);
  });

  it('is flipped left to right and top to bottom, as one step called Flip, and twice is exactly back', () => {
    const { doc, page } = open();
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1').points).toEqual([[240, 60], [40, 210], [240, 210]]);
    expect(doc.undoLabel).toBe('Flip');
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1')).toEqual(triangle);
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText));
    expect(byId(page(), 'o1').points).toEqual([[40, 210], [240, 60], [40, 60]]);
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText));
    expect(byId(page(), 'o1')).toEqual(triangle);
  });

  it('is brought back onto the page when a turn would leave it where it could not be found', () => {
    const { doc, page } = open();
    // All but its bottom-left corner is off the left of the page.
    run(doc, edit.moveObjects(page(), ['o1'], -225, 0, measureText));
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 180, measureText));
    const turned = byId(page(), 'o1');
    expect(turned.rotation).toBe(180);
    const right = Math.max(...turned.points.map(([x]) => x));
    expect(right).toBeGreaterThanOrEqual(10);
  });
});

describe('a polygon, sized as a rectangle is', () => {
  it('is placed and sized by typed numbers, which spread its corners through the new box', () => {
    const { doc, page } = open();
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'x', 72.5, measureText));
    expect(byId(page(), 'o1').points).toEqual(movedBy(32.5, 0));
    expect(doc.undoLabel).toBe('Move');
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'width', 100, measureText));
    expect(byId(page(), 'o1').points).toEqual([[72.5, 60], [172.5, 210], [72.5, 210]]);
    expect(doc.undoLabel).toBe('Resize');
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'height', 75, measureText));
    expect(byId(page(), 'o1').points).toEqual([[72.5, 60], [172.5, 135], [72.5, 135]]);
    // The number it has already is nothing to do.
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'height', 75, measureText)).toBeNull();
  });

  it('has the eight handles of its box, and its corners are scaled as one is dragged', () => {
    const { doc, page } = open();
    expect(handlesOf(triangle, page(), measureText).map(({ handle }) => handle)).toEqual(['top-left', 'top', 'top-right', 'right', 'bottom-right', 'bottom', 'bottom-left', 'left']);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [140, 135], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[40, 60], [140, 135], [40, 135]]);
    expect(doc.undoLabel).toBe('Resize');
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'top-left', [20.25, 35], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[20.25, 35], [140, 135], [20.25, 135]]);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'right', [340, 500], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[20.25, 35], [340, 135], [20.25, 135]]);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'top', [0, 85], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[20.25, 85], [340, 135], [20.25, 135]]);
  });

  it('keeps its proportions when a corner is dragged with Shift held, and not otherwise, as a rectangle does', () => {
    const { doc, page } = open();
    expect(keepsProportions(triangle, true)).toBe(true);
    expect(keepsProportions(triangle, false)).toBe(false);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [340, 100], true, measureText));
    // Half as wide again, so half as tall again, whatever the pointer's height.
    expect(byId(page(), 'o1').points).toEqual([[40, 60], [340, 285], [40, 285]]);
  });

  it('is nothing to do when a handle is left where it was, or it is locked', () => {
    const { doc, page } = open();
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [240, 210], false, measureText)).toBeNull();
    run(doc, edit.setLocked(page(), ['o1'], true));
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [300, 300], false, measureText)).toBeNull();
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'width', 50, measureText)).toBeNull();
  });

  it('stops a page clear of the page, and is made no less than a point across or down', () => {
    const { doc, page } = open();
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [5000, 5000], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[40, 60], [1224, 1584], [40, 1584]]);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [0, 0], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[40, 60], [41, 61], [40, 61]]);
  });

  it('that is turned has its handles on its turned box, and the side or corner opposite the one dragged stays where it is', () => {
    const { page } = open();
    const opposite: Record<string, number[]> = { 'top-left': [2], top: [2, 3], 'top-right': [3], right: [0, 3], 'bottom-right': [0], bottom: [0, 1], 'bottom-left': [1], left: [1, 2] };
    for (const rotation of [30, 90, 137.5, 200, 315]) {
      const turned: PolygonObject = { ...triangle, rotation };
      const before = outlineOf(turned, page(), measureText)!;
      for (const [handle, corners] of Object.entries(opposite)) {
        const from = handlesOf(turned, page(), measureText).find((each) => each.handle === handle)!.at;
        const command = edit.resizeObject(page(), turned, handle as Handle, [from[0] + 23, from[1] - 17], false, measureText)!;
        expect(command, `${rotation} ${handle}`).not.toBeNull();
        const doc = new LessonDocument({ lesson: { ...blankLesson().lesson, pages: [{ ...page(), objects: [turned] }] }, assets: new Map() });
        doc.execute(command);
        const resized = doc.lesson.pages[0]!.objects[0] as PolygonObject;
        expect(resized.rotation).toBe(rotation);
        const after = outlineOf(resized, page(), measureText)!;
        for (const corner of corners) {
          const apart = Math.hypot(after[corner]![0] - before[corner]![0], after[corner]![1] - before[corner]![1]);
          // Each corner is saved to a hundredth of a point, so the box around them can be that far out.
          expect(apart, `${rotation} ${handle} corner ${corner}`).toBeLessThan(0.015);
        }
      }
    }
  });

  it('that is turned is left exactly as it is, and nothing is saved, when a handle is let go where it was', () => {
    const { page } = open();
    const turned: PolygonObject = { ...triangle, rotation: 30 };
    const from = handlesOf(turned, page(), measureText).find((each) => each.handle === 'right')!.at;
    expect(edit.resizeObject(page(), turned, 'right', from, false, measureText)).toBeNull();
  });
});

describe('a fill and an outline', () => {
  const words: TextObject = { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 50, y: 500, width: 100, text: 'Words', fontSize: 16, bold: false, italic: false, align: 'left', color: '#1c2530' };
  const stroke: LessonObject = { id: 'o4', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 3, points: [[10, 10, 0.5], [60, 20, 0.5]] } as LessonObject;
  const picture: LessonObject = { id: 'o5', type: 'image', layer: 'middle', z: 3, x: 300, y: 100, width: 40, height: 30, asset: 'assets/0a1b2c.png' } as LessonObject;
  const star = { id: 'o6', type: 'star', layer: 'middle', z: 4, fill: '#ffffff', stroke: '#000000', strokeWidth: 1 } as LessonObject;

  it('are what a shape and a polygon are painted with, and no other kind is', () => {
    expect(paintOf(triangle)).toEqual({ fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2 });
    expect(paintOf(box)).toEqual({ fill: null, stroke: '#1c2530', strokeWidth: 1 });
    for (const object of [words, stroke, picture]) expect(paintOf(object), object.type).toBeNull();
    // A kind from a newer build is not painted here, whatever fields it has.
    expect(paintOf(star)).toBeNull();
  });

  it('are changed on the shapes and polygons among the objects given, as one step, and on nothing else', () => {
    const file = blankLesson();
    file.lesson.pages[0]!.objects = [triangle, box, words, stroke, picture, star];
    const all = new LessonDocument(file);
    const first = (): Page => all.lesson.pages[0]!;
    run(all, edit.restyleShapes(first(), ['o1', 'o2', 'o3', 'o4', 'o5', 'o6'], { fill: '#fdf0c4', strokeWidth: 3 }));
    expect(byId(first(), 'o1')).toEqual({ ...triangle, fill: '#fdf0c4', strokeWidth: 3 });
    expect(byId(first(), 'o2')).toEqual({ ...box, fill: '#fdf0c4', strokeWidth: 3 });
    for (const untouched of [words, stroke, picture, star]) expect(byId(first(), untouched.id)).toBe(untouched);
    expect(all.undoLabel).toBe('Change Shape');
    all.undo();
    expect(first().objects).toEqual([triangle, box, words, stroke, picture, star]);
  });

  it('are left alone on one that already has them', () => {
    const { page } = open();
    expect(edit.restyleShapes(page(), ['o1'], { fill: '#d6ecf3', stroke: '#0b6e8f' })).toBeNull();
  });

  it('are still changed on a polygon that is locked, as on a shape', () => {
    const { doc, page } = open();
    run(doc, edit.setLocked(page(), ['o1'], true));
    run(doc, edit.restyleShapes(page(), ['o1'], { stroke: null }));
    expect(byId(page(), 'o1').stroke).toBeNull();
  });

  it('go to a polygon along with a new kind of shape, which only a shape takes', () => {
    const { doc, page } = open();
    run(doc, edit.restyleShapes(page(), ['o1', 'o2'], { shape: 'ellipse', fill: '#e9e2f5' }));
    expect(byId<ShapeObject>(page(), 'o2')).toMatchObject({ shape: 'ellipse', fill: '#e9e2f5' });
    expect(byId(page(), 'o1')).toEqual({ ...triangle, fill: '#e9e2f5' });
    // A kind of shape alone is nothing to do to a polygon.
    expect(edit.restyleShapes(page(), ['o1'], { shape: 'line' })).toBeNull();
    expect(byId(page(), 'o1')).not.toHaveProperty('shape');
  });
});

describe('adding a polygon', () => {
  const paint = { fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 3 };

  it('puts it on Middle, on top, through its corners, as one step called Add Polygon', () => {
    const { doc, page } = open();
    run(doc, edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100], [350, 180.5]]));
    expect(byId(page(), 'o3')).toEqual({ id: 'o3', type: 'polygon', layer: 'middle', z: 2, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 3, points: [[300, 100], [400, 100], [350, 180.5]] });
    expect(doc.undoLabel).toBe('Add Polygon');
    // Its fields are in the one order, so that it is saved as the same text however it was drawn.
    expect(Object.keys(byId(page(), 'o3'))).toEqual(['id', 'type', 'layer', 'z', 'fill', 'stroke', 'strokeWidth', 'points']);
  });

  it('puts one drawn while teaching on the class layer, where it goes when the page is reset', () => {
    const { doc, page } = open();
    run(doc, edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100], [350, 180]], true));
    expect(byId(page(), 'o3')).toMatchObject({ layer: 'class', z: 0 });
    // Drawn in class it was never prepared anywhere, so a drag while teaching simply moves it.
    run(doc, edit.moveInClass(page(), ['o3'], 10, 20, measureText, new Set()));
    expect(byId(page(), 'o3').points).toEqual([[310, 120], [410, 120], [360, 200]]);
    expect(byId(page(), 'o3')).not.toHaveProperty('movedInClass');
    run(doc, edit.resetPage(page()));
    expect(page().objects.map((object) => object.id)).toEqual(['o1', 'o2']);
  });

  it('keeps its corners where one can be drawn and on the hundredths, one for each place', () => {
    const { doc, page } = open();
    const places: Array<[number, number]> = [[300.004, 100.005], [300, 100.01], [700, 100], [350, 5000], [300, 100.01]];
    // While preparing that is on the page or no more than a page clear of it: 792 below the bottom of a page 792 tall.
    run(doc, edit.addPolygon(page(), 'o3', paint, places));
    expect(byId(page(), 'o3').points).toEqual([[300, 100.01], [700, 100], [350, 1584]]);
    // And on the page for one drawn in class.
    run(doc, edit.addPolygon(page(), 'o4', paint, places, true));
    expect(byId(page(), 'o4').points).toEqual([[300, 100.01], [612, 100], [350, 792]]);
  });

  it('is nothing to do with fewer than three corners', () => {
    const { page } = open();
    expect(edit.addPolygon(page(), 'o3', paint, [])).toBeNull();
    expect(edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100]])).toBeNull();
    // Three places that are only two.
    expect(edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100], [400, 100.001]])).toBeNull();
    expect(edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100], [300, 100]])).toBeNull();
  });

  it('may have every corner in one line, as a rectangle may have no width', () => {
    const { doc, page } = open();
    run(doc, edit.addPolygon(page(), 'o3', paint, [[300, 100], [400, 100], [350, 100]]));
    expect(byId(page(), 'o3').points).toHaveLength(3);
  });

  it('leaves the corners it was handed as they were', () => {
    const { doc, page } = open();
    const handed: Array<[number, number]> = [[300.004, 100], [400, 100], [350, 180]];
    run(doc, edit.addPolygon(page(), 'o3', paint, handed));
    expect(handed).toEqual([[300.004, 100], [400, 100], [350, 180]]);
    expect(byId(page(), 'o3').points).not.toBe(handed);
  });
});

describe('the wear of resizing a polygon, which is saved as its corners alone, each to a hundredth of a point', () => {
  /** Seven equal sides in a box 200 points by 150 with its corner at 40, 60. */
  const heptagon: PolygonObject = { ...triangle, points: regularPolygon(7, { left: 40, top: 60, width: 200, height: 150 }) };

  /** The polygon after its bottom-right corner is dragged to a size and then back to the size it was, and how far its worst corner is from where it began, in points, across or down. */
  function thereAndBack(start: PolygonObject, width: number, height: number): number {
    const doc = new LessonDocument({ lesson: { ...blankLesson().lesson, pages: [{ id: 'p1', size: [612, 792], background: null, objects: [start] }] }, assets: new Map() });
    const page = (): Page => doc.lesson.pages[0]!;
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [40 + width, 60 + height], false, measureText));
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [240, 210], false, measureText));
    const now = byId(page(), 'o1').points;
    return Math.max(...now.flatMap(([x, y], index) => [Math.abs(x - start.points[index]![0]), Math.abs(y - start.points[index]![1])]));
  }

  it('is no more than two hundredths of a point for a polygon made bigger and back, or as small as half its size and back', () => {
    for (const [width, height] of [[300, 225], [333.33, 170.5], [500, 700], [100, 75], [140.4, 99.9]] as const) {
      expect(thereAndBack(heptagon, width, height), `${width} by ${height}`).toBeLessThanOrEqual(0.02);
    }
    // The box around its corners is exactly the box it had.
    expect(thereAndBack({ ...heptagon, points: [[40, 60], [240, 60], [240, 210], [40, 210]] }, 100, 75)).toBe(0);
  });

  it('grows with how small it was made: squeezed to a point across and back, a corner can be most of a point out, and never more than a whole one', () => {
    const worn = thereAndBack(heptagon, 1, 1);
    expect(worn).toBeGreaterThan(0.02);
    expect(worn).toBeLessThanOrEqual(1);
  });
});

describe('a polygon with every corner in one line', () => {
  /** Level: no height at all. */
  const level: PolygonObject = { ...triangle, id: 'o1', points: [[100, 300], [200, 300], [150, 300]] };
  /** Upright: no width at all. */
  const upright: PolygonObject = { ...triangle, id: 'o1', points: [[300, 100], [300, 200], [300, 150]] };
  const pageWith = (object: PolygonObject): Page => ({ id: 'p1', size: [612, 792], background: null, objects: [object] });
  const handles = (object: PolygonObject) => handlesOf(object, pageWith(object), measureText);

  it('has no size the other way to change, so it has handles only on the two sides that there is a size between', () => {
    expect(handles(level)).toEqual([
      { handle: 'left', at: [100, 300] },
      { handle: 'right', at: [200, 300] },
    ]);
    expect(handles(upright)).toEqual([
      { handle: 'top', at: [300, 100] },
      { handle: 'bottom', at: [300, 200] },
    ]);
  });

  it('is left as it is by a handle that is pressed and let go where it is', () => {
    for (const object of [level, upright]) {
      for (const { handle, at } of handles(object)) {
        expect(edit.resizeObject(pageWith(object), object, handle, at, false, measureText), `${handle}`).toBeNull();
        expect(edit.resizeObject(pageWith(object), object, handle, at, true, measureText), `${handle} with Shift`).toBeNull();
      }
    }
  });

  it('has no handle that pulls the way it has no size, so nothing moves it that way', () => {
    for (const handle of ['top', 'top-left', 'top-right', 'bottom', 'bottom-left', 'bottom-right'] as const) {
      expect(edit.resizeObject(pageWith(level), level, handle, [150, 300], false, measureText), handle).toBeNull();
      expect(edit.resizeObject(pageWith(level), level, handle, [150, 250], false, measureText), handle).toBeNull();
    }
    for (const handle of ['left', 'top-left', 'bottom-left', 'right', 'top-right', 'bottom-right'] as const) {
      expect(edit.resizeObject(pageWith(upright), upright, handle, [300, 150], false, measureText), handle).toBeNull();
      expect(edit.resizeObject(pageWith(upright), upright, handle, [350, 150], false, measureText), handle).toBeNull();
    }
  });

  it('is made longer or shorter by a side that is dragged, and stays in its line', () => {
    const doc = new LessonDocument({ lesson: { ...blankLesson().lesson, pages: [pageWith(level)] }, assets: new Map() });
    const page = (): Page => doc.lesson.pages[0]!;
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'right', [300, 360], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[100, 300], [300, 300], [200, 300]]);
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'left', [50, 10], false, measureText));
    expect(byId(page(), 'o1').points).toEqual([[50, 300], [300, 300], [175, 300]]);

    const other = new LessonDocument({ lesson: { ...blankLesson().lesson, pages: [pageWith(upright)] }, assets: new Map() });
    const first = (): Page => other.lesson.pages[0]!;
    run(other, edit.resizeObject(first(), byId(first(), 'o1'), 'bottom', [10, 400], false, measureText));
    expect(byId(first(), 'o1').points).toEqual([[300, 100], [300, 400], [300, 250]]);
  });

  it('that is turned still has its two handles, on its line as that is drawn', () => {
    const turned: PolygonObject = { ...level, rotation: 90 };
    expect(handles(turned)).toEqual([
      { handle: 'left', at: [150, 250] },
      { handle: 'right', at: [150, 350] },
    ]);
    for (const { handle, at } of handles(turned)) expect(edit.resizeObject(pageWith(turned), turned, handle, at, false, measureText), handle).toBeNull();
  });

  it('with every corner at one place has no handles at all', () => {
    const dot: PolygonObject = { ...triangle, points: [[100, 100], [100, 100], [100, 100]] };
    expect(handles(dot)).toEqual([]);
  });
});

describe('a flip that leaves what it flips exactly as it was', () => {
  const level: PolygonObject = { ...triangle, points: [[100, 300], [200, 300], [150, 300]] };
  const upright: PolygonObject = { ...triangle, points: [[300, 100], [300, 200], [300, 150]] };
  const on = (object: LessonObject): Page => ({ id: 'p1', size: [612, 792], background: null, objects: [object] });

  it('is nothing to do for a polygon with every corner in one line, flipped across that line', () => {
    expect(edit.flipObject(on(level), level, 'vertical', measureText)).toBeNull();
    expect(edit.flipObject(on(upright), upright, 'horizontal', measureText)).toBeNull();
    // Flipped end for end it does change: its corners change places along the line.
    expect(edit.flipObject(on(level), level, 'horizontal', measureText)).not.toBeNull();
    expect(edit.flipObject(on(upright), upright, 'vertical', measureText)).not.toBeNull();
  });

  it('is nothing to do for a stroke of ink drawn dead level, flipped top to bottom, or dead upright, flipped left to right', () => {
    const stroke = (points: Array<[number, number, number]>): LessonObject => ({ id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 3, points }) as LessonObject;
    const across = stroke([[100, 300, 0.5], [150, 300, 0.7], [200, 300, 0.5]]);
    const down = stroke([[300, 100, 0.5], [300, 200, 0.5]]);
    expect(edit.flipObject(on(across), across, 'vertical', measureText)).toBeNull();
    expect(edit.flipObject(on(down), down, 'horizontal', measureText)).toBeNull();
    expect(edit.flipObject(on(across), across, 'horizontal', measureText)).not.toBeNull();
  });

  it('is still a flip for one that is turned to a slant: it is then turned the other way, though its corners stay', () => {
    const slanted: PolygonObject = { ...level, rotation: 30 };
    const doc = new LessonDocument({ lesson: { ...blankLesson().lesson, pages: [on(slanted)] }, assets: new Map() });
    run(doc, edit.flipObject(doc.lesson.pages[0]!, slanted, 'vertical', measureText));
    expect(doc.lesson.pages[0]!.objects[0]).toEqual({ ...level, rotation: 330 });
    // Turned half-way round, the other way is the same way, and there is nothing to do.
    const halfWay: PolygonObject = { ...level, rotation: 180 };
    expect(edit.flipObject(on(halfWay), halfWay, 'vertical', measureText)).toBeNull();
  });
});
