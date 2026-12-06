import { describe, expect, it } from 'vitest';
import type { AssetMap, LessonObject, Page, PolygonObject, ShapeObject } from '../../../src/format';
import { parseClip, serializeClip } from '../../../src/format';
import { LessonDocument, blankLesson, boxSelection, edit, hiddenOn, selectableOn } from '../../../src/model';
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
  it('is selected on the page, moved as a drag or the arrow keys move it, and kept on the page', () => {
    const { doc, page } = open();
    expect(selectableOn(page(), 'kept')).toEqual(['o1', 'o2']);
    run(doc, edit.moveObjects(page(), ['o1'], 12.345, -7, measureText));
    expect(byId(page(), 'o1').points).toEqual([[52.35, 53], [252.35, 203], [52.35, 203]]);
    // Ten points of it stay on the page: the top-left of the box around its corners goes no further than that.
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    expect(byId(page(), 'o1').points[0]).toEqual([602, 53]);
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
    run(doc, edit.moveInClass(page(), ['o1'], 30, -10, measureText));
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
