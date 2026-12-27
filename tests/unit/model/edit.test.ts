import { describe, expect, it } from 'vitest';
import { clipObjects, clipOf, parseClip, serializeClip } from '../../../src/format';
import type { AssetMap, Clip, InkObject, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import {
  CommandError,
  DEFAULT_SHAPE_STYLE,
  DEFAULT_TEXT_STYLE,
  LessonDocument,
  addObject,
  boundsOf,
  boundsOfAll,
  drawOrder,
  edit,
  hiddenOn,
  hugWidth,
  measure,
  resizePage,
  textStyleOf,
  toBeCentred,
  toHundredths,
  updateObject,
} from '../../../src/model';
import { allObjectsLessonFile } from '../../helpers/all-objects';
import type { Rubbed } from '../../../src/model';
import { measureText, rubbedAlong, run } from '../../helpers/editing';

/** No files: none of the objects these tests copy needs one. */
const noFiles: AssetMap = new Map();

/**
 * Every editing action, run on a lesson with no screen. Each test opens the
 * lesson that holds one of everything, runs the action as the app would, and
 * looks at what the lesson holds afterwards.
 */

/**
 * Opens the lesson. `page` and `second` are asked for afresh each time they
 * are wanted: an edit to a page puts a changed copy in its place, so a page
 * read before an edit is not the page afterwards.
 */
async function open(): Promise<{ doc: LessonDocument; page: () => Page; second: () => Page }> {
  const doc = new LessonDocument(await allObjectsLessonFile());
  return { doc, page: () => doc.lesson.pages[0]!, second: () => doc.lesson.pages[1]! };
}

const byId = <T extends LessonObject = LessonObject>(page: Page, id: string): T =>
  page.objects.find((object) => object.id === id) as T;

describe('several changes as one step', () => {
  it('is nothing at all when there are none', () => {
    expect(edit.asOne('Move', [])).toBeNull();
  });

  it('is the change itself when there is one', () => {
    const only = updateObject('p1', 'o1', { x: 1 }, 'Move');
    expect(edit.asOne('Move', [only])).toBe(only);
  });

  it('is undone all together when there are more', async () => {
    const { doc, page } = await open();
    const both = edit.asOne('Nudge', [updateObject('p1', 'o1', { x: 1 }), updateObject('p1', 'o5', { x: 2 })]);
    run(doc, both);
    expect(doc.undoLabel).toBe('Nudge');
    doc.undo();
    expect([byId<ShapeObject>(page(), 'o1').x, byId<ShapeObject>(page(), 'o5').x]).toEqual([90, 100]);
    expect(doc.canUndo).toBe(false);
  });
});

describe('what undo leaves behind', () => {
  it('puts a changed object back as it was, field for field in the same order', async () => {
    const { doc, page } = await open();
    const before = JSON.stringify(doc.lesson);
    doc.execute(edit.moveObjects(page(), ['o2', 'o5', 'o11'], 30, 40, measureText)!);
    doc.execute(edit.labelShapes(page(), ['o7'], 'New')!);
    doc.undo();
    doc.undo();
    expect(JSON.stringify(doc.lesson)).toBe(before);
  });

  it('puts a removed field back where it was among the fields of its object', async () => {
    const { doc, page } = await open();
    const fields = (): string[] => Object.keys(byId(page(), 'o2'));
    const before = fields();
    expect(before.indexOf('autoWidth')).toBe(7);

    doc.execute(edit.setFitsWidth(page(), byId<TextObject>(page(), 'o2'), false, measureText)!);
    expect(fields()).not.toContain('autoWidth');
    doc.undo();
    expect(fields()).toEqual(before);
  });
});

describe('what an edit leaves alone', () => {
  it('puts a changed copy in place of the object and its page, and leaves everything else the very same', async () => {
    const { doc, page, second } = await open();
    const [pageBefore, otherPage] = [page(), second()];
    const [moved, untouched, classInk] = [byId(page(), 'o1'), byId(page(), 'o7'), byId(page(), 'k1')];

    doc.execute(edit.moveObjects(page(), ['o1'], 5, 5, measureText)!);

    expect(page()).not.toBe(pageBefore);
    expect(byId(page(), 'o1')).not.toBe(moved);
    // What was in hand before the edit is as it was. It is the lesson that moved on.
    expect(moved).toMatchObject({ x: 90, y: 110 });
    expect(pageBefore.objects).toContain(moved);

    expect(byId(page(), 'o7')).toBe(untouched);
    expect(byId(page(), 'k1')).toBe(classInk);
    expect(second()).toBe(otherPage);
  });

  it('gives back the very same objects on undo', async () => {
    const { doc, page } = await open();
    const [pageBefore, moved] = [page(), byId(page(), 'o1')];
    doc.execute(edit.moveObjects(page(), ['o1'], 5, 5, measureText)!);
    doc.undo();
    expect(page()).toBe(pageBefore);
    expect(byId(page(), 'o1')).toBe(moved);
  });

  it('copies only the buttons that pointed at a deleted object, on whatever page they are', async () => {
    const { doc, page, second } = await open();
    const [button, other, otherPage] = [byId(page(), 'o5'), byId(page(), 'o9'), second()];
    doc.execute(edit.deleteObjects(page(), ['o6'])!);

    expect(byId(page(), 'o5')).not.toBe(button);
    expect(button.onTap).toEqual({ toggle: ['o6'] });
    expect(byId(page(), 'o9')).toBe(other);
    expect(second()).toBe(otherPage);
  });
});

describe('pages', () => {
  it('adds a blank page where it is asked to', async () => {
    const { doc } = await open();
    run(doc, edit.addBlankPage(doc.newId('p'), 'landscape', 1));
    expect(doc.lesson.pages.map((each) => each.id)).toEqual(['p1', 'p3', 'p2']);
    expect(doc.lesson.pages[1]).toEqual({ id: 'p3', size: [792, 612], background: null, objects: [] });
  });

  it('deletes a page, but never the only one', async () => {
    const { doc, page, second } = await open();
    run(doc, edit.deletePage(second()));
    expect(doc.lesson.pages.map((each) => each.id)).toEqual(['p1']);
    expect(doc.undoLabel).toBe('Delete Page');
    expect(() => doc.execute(edit.deletePage(page()))).toThrow(new CommandError('A lesson needs at least one page.'));
  });

  it('duplicates a page straight after it, with fresh ids and nothing from the class layer', async () => {
    const { doc, page } = await open();
    run(doc, edit.duplicatePage(doc.lesson, page(), (prefix) => doc.newId(prefix)));
    expect(doc.undoLabel).toBe('Duplicate Page');
    expect(doc.lesson.pages.map((each) => each.id)).toEqual(['p1', 'p3', 'p2']);

    const copy = doc.lesson.pages[1]!;
    expect(copy.size).toEqual(page().size);
    // The same PDF page behind it, and the PDF is not stored twice.
    expect(copy.background).toEqual(page().background);
    // The original's twelve prepared objects are o1 to o12, and the lesson's ids ran to o19.
    // Its class ink and the shape drawn in class are left behind, and take no ids.
    expect(copy.objects.map((object) => object.id)).toEqual(Array.from({ length: 12 }, (_, index) => `o${index + 20}`));
    expect(copy.objects.some((object) => object.layer === 'class')).toBe(false);
    expect(page().objects.filter((object) => object.layer === 'class').map((object) => object.id)).toEqual(['k1', 'k2', 'o19']);
    const prepared = page().objects.filter((object) => object.layer !== 'class');
    expect(copy.objects.map(({ id: _id, onTap: _onTap, ...rest }) => rest)).toEqual(prepared.map(({ id: _id, onTap: _onTap, ...rest }) => rest));
  });

  it('duplicates a page as it was prepared, with nothing on the copy moved in class', async () => {
    const { doc, page } = await open();
    doc.execute(edit.moveInClass(page(), ['o5', 'o2'], 10, 20, measureText)!);
    run(doc, edit.duplicatePage(doc.lesson, page(), (prefix) => doc.newId(prefix)));
    const copy = doc.lesson.pages[1]!;
    expect(copy.objects.some((object) => 'movedInClass' in object)).toBe(false);
    expect(byId(page(), 'o5').movedInClass).toEqual([10, 20]);
    // Otherwise each copy is its original, field for field.
    expect(byId(copy, 'o24')).toEqual({ ...byId(page(), 'o5'), id: 'o24', movedInClass: undefined, onTap: { toggle: ['o25'] } });
  });

  it("points a duplicated page's buttons at the copies of what they showed", async () => {
    const { doc, page } = await open();
    run(doc, edit.duplicatePage(doc.lesson, page(), (prefix) => doc.newId(prefix)));
    const copy = doc.lesson.pages[1]!;
    // o5 shows o6, and o9 shows o7 and o8. Their copies are o24, o25, o28, o26 and o27.
    expect(byId(copy, 'o24').onTap).toEqual({ toggle: ['o25'] });
    expect(byId(copy, 'o28').onTap).toEqual({ toggle: ['o26', 'o27'] });
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });
    // While teaching, the copy's answer starts hidden like the original's, and each button shows its own.
    expect([...hiddenOn(copy, new Map())]).toEqual(['o25']);
  });

  it('duplicates a page without a button’s link to what was drawn in class', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setTapTarget(page(), byId(page(), 'o5'), 'o19', true)!);
    run(doc, edit.duplicatePage(doc.lesson, page(), (prefix) => doc.newId(prefix)));
    expect(byId(doc.lesson.pages[1]!, 'o24').onTap).toEqual({ toggle: ['o25'] });
  });

  it('moves a page to another place among the pages', async () => {
    const { doc, page, second } = await open();
    expect(edit.movePage(doc.lesson, page(), 0)).toBeNull();
    expect(edit.movePage(doc.lesson, second(), 1)).toBeNull();
    run(doc, edit.movePage(doc.lesson, page(), 1));
    expect(doc.undoLabel).toBe('Move Page');
    expect(doc.lesson.pages.map((each) => each.id)).toEqual(['p2', 'p1']);
    expect(() => doc.execute(edit.movePage(doc.lesson, doc.lesson.pages[0]!, 2)!)).toThrow(CommandError);
  });

  it('saves a typed page size on the hundredths of a point', async () => {
    const { doc, second } = await open();
    run(doc, edit.setPageSize(second(), [500.123, 650.996], measureText));
    expect(second().size).toEqual([500.12, 651]);
    // The size it then has, typed with more digits, is the size it has: nothing to do.
    expect(edit.setPageSize(second(), [500.1204, 651.0049], measureText)).toBeNull();
  });

  it('changes only the side of a page that is given a new number, and leaves the other as it is saved', async () => {
    const { doc, second } = await open();
    // A page from before a typed size was rounded: its height has more digits than are saved now.
    doc.execute(resizePage(second().id, [792, 612.3456]));
    // The Page menu gives both sides, the one that was typed and the other as the page has it.
    run(doc, edit.setPageSize(second(), [500.123, 612.3456], measureText));
    expect(second().size).toEqual([500.12, 612.3456]);
    // Both as the page has them is nothing to do, whatever digits they have.
    expect(edit.setPageSize(second(), [500.12, 612.3456], measureText)).toBeNull();
    // The side with the long tail is rounded when it is the one given a new number.
    run(doc, edit.setPageSize(second(), [500.12, 700.987], measureText));
    expect(second().size).toEqual([500.12, 700.99]);
  });

  it('gives a blank page a size, as one step', async () => {
    const { doc, second } = await open();
    expect(edit.setPageSize(second(), [792, 612], measureText)).toBeNull();
    run(doc, edit.setPageSize(second(), [960, 540], measureText));
    expect(doc.undoLabel).toBe('Change Page Size');
    expect(second().size).toEqual([960, 540]);
    doc.undo();
    expect(second().size).toEqual([792, 612]);
    expect(doc.canUndo).toBe(false);
  });

  it('leaves where it is whatever a smaller page leaves off it and within reach', async () => {
    const { doc, second } = await open();
    const before = structuredClone(second().objects);
    run(doc, edit.setPageSize(second(), [400, 300], measureText));
    // The line and the box of text start at the new right edge, and the ink is below the new bottom one.
    for (const id of ['o13', 'o15', 'o16', 'o17', 'o18']) expect(byId(second(), id)).toEqual(before.find((object) => object.id === id));
  });

  it('brings back within reach of a smaller page whatever would be left where it could not be found', async () => {
    const { doc, second } = await open();
    const before = structuredClone(second().objects);
    run(doc, edit.setPageSize(second(), [180, 180], measureText));

    // Nothing is more than a page's width or height clear of the page: nothing starts past 360 across or down.
    expect(byId<ShapeObject>(second(), 'o16')).toMatchObject({ x: 360, y: 260 });
    expect(byId<TextObject>(second(), 'o17')).toMatchObject({ x: 360, y: 290 });
    // The stroke of ink covered from 463 down. Every point of it moves up by the same 103.
    const ink = byId<InkObject>(second(), 'o18');
    const inkBefore = before.find((object) => object.id === 'o18') as InkObject;
    expect(ink.points.map(([x, y]) => [x, y])).toEqual(inkBefore.points.map(([x, y]) => [x, Math.round((y - 103) * 100) / 100]));
    // What was already within reach is left where it was.
    expect(byId(second(), 'o13')).toEqual(before[0]);
    expect(byId(second(), 'o15')).toEqual(before[2]);
  });

  it('measures again a text box that hugs its words, which the narrower page now wraps', async () => {
    const { doc, second } = await open();
    run(doc, edit.setPageSize(second(), [400, 612], measureText));
    // The heading starts 80 across, so on a page 400 wide it has 320 to itself.
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 80, y: 90, width: 320, autoWidth: true });
    // A box that wraps at a width of its own is not measured.
    expect(byId<TextObject>(second(), 'o17').width).toBe(300);
  });

  it('refuses to resize a page from a PDF, or to a size no page can be', async () => {
    const { doc, page, second } = await open();
    expect(() => doc.execute(edit.setPageSize(page(), [960, 540], measureText)!)).toThrow('A page from a PDF keeps the size of the PDF page.');
    expect(() => doc.execute(edit.setPageSize(second(), [20, 540], measureText)!)).toThrow('A page can be from 72 to 3600 points each way.');
    expect(second().size).toEqual([792, 612]);
  });
});

describe('text', () => {
  const style = { ...DEFAULT_TEXT_STYLE, bold: true };

  it('adds a box that wraps at the width a new box is given, on top of the middle layer, with its fields in the saved order', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    run(doc, edit.addText(page(), id, { x: 40, y: 50 }, 'Momentum', style));

    const added = byId<TextObject>(page(), id);
    // Half the width of its page, which is 612 across. It says nothing of hugging its words: it wraps.
    expect(added).toStrictEqual({ id, type: 'text', layer: 'middle', z: 8, x: 40, y: 50, width: 306, text: 'Momentum', ...style });
    expect(Object.keys(added)).toEqual([
      'id', 'type', 'layer', 'z', 'x', 'y', 'width', 'text', 'fontSize', 'bold', 'italic', 'align', 'color',
    ]);
    expect(doc.undoLabel).toBe('Add Text');
  });

  it('adds a narrower box where there is not the room for that before the page’s right edge', async () => {
    const { doc, page, second } = await open();
    const near = doc.newId('o');
    run(doc, edit.addText(page(), near, { x: 500, y: 50 }, 'Momentum', style));
    expect(byId<TextObject>(page(), near).width).toBe(112);
    // The second page is 792 across.
    const wide = doc.newId('o');
    run(doc, edit.addText(second(), wide, { x: 40, y: 50 }, 'Momentum', style));
    expect(byId<TextObject>(second(), wide).width).toBe(396);
  });

  it('adds a box the share of its page it is given wide', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    run(doc, edit.addText(page(), id, { x: 40, y: 50 }, 'Momentum', style, 0.75));
    expect(byId<TextObject>(page(), id).width).toBe(459);
  });

  it('saves a new box on the hundredths of a point, wherever the click that placed it fell', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    // A click on a page drawn at an odd size is at no round number of points.
    run(doc, edit.addText(page(), id, { x: 375.74697580645162, y: 32.464285714285715 }, 'Momentum', style));
    // Its width is from where it was put, and is on the hundredths too.
    expect(byId<TextObject>(page(), id)).toMatchObject({ x: 375.75, y: 32.46, width: 236.25 });
  });

  it('keeps a new box on the page, as a click does, wherever it is told to put it', async () => {
    const { doc, page } = await open();
    // The page is 612 by 792. A click can put a corner no nearer than ten points to its right and bottom edges.
    const beyond = doc.newId('o');
    run(doc, edit.addText(page(), beyond, { x: 700, y: 900 }, 'Momentum', style));
    expect(byId<TextObject>(page(), beyond)).toMatchObject({ x: 602, y: 782, width: 10 });
    const before = doc.newId('o');
    run(doc, edit.addText(page(), before, { x: -30, y: -5 }, 'Momentum', style));
    expect(byId<TextObject>(page(), before)).toMatchObject({ x: 0, y: 0, width: 306 });
  });

  it('adds nothing for words with nothing to see in them', async () => {
    const { page } = await open();
    expect(edit.addText(page(), 'o99', { x: 40, y: 50 }, '  \n ', style)).toBeNull();
  });

  it('changes the words of a box that hugs them, and keeps its new width', async () => {
    const { doc, page } = await open();
    const box = byId<TextObject>(page(), 'o2');
    run(doc, edit.editText(page(), box, 'Potential energy', textStyleOf(box), 222.2));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ text: 'Potential energy', width: 222.2, autoWidth: true });
    expect(doc.undoLabel).toBe('Edit Text');
  });

  it('changes the words of a box that wraps, and leaves its width alone', async () => {
    const { doc, page } = await open();
    const box = byId<TextObject>(page(), 'o4');
    run(doc, edit.editText(page(), box, 'Shorter', textStyleOf(box), 55));
    expect(byId<TextObject>(page(), 'o4')).toMatchObject({ text: 'Shorter', width: 190 });
  });

  it('changes the formatting typed with, along with the words', async () => {
    const { doc, page } = await open();
    const box = byId<TextObject>(page(), 'o4');
    run(doc, edit.editText(page(), box, 'Now in red', { ...textStyleOf(box), color: '#c0392b', italic: true }, 80));
    expect(byId<TextObject>(page(), 'o4')).toMatchObject({ text: 'Now in red', color: '#c0392b', italic: true, bold: false });
  });

  it('does nothing when the box was opened and closed with nothing changed', async () => {
    const { page } = await open();
    const box = byId<TextObject>(page(), 'o2');
    // Even though it measures differently now, measuring alone is not an edit.
    expect(edit.editText(page(), box, box.text, textStyleOf(box), 999)).toBeNull();
  });

  it('removes a box that is left empty, and takes it off the button that showed it', async () => {
    const { doc, page } = await open();
    const answer = byId<TextObject>(page(), 'o6');
    run(doc, edit.editText(page(), answer, '   ', textStyleOf(answer), 0));
    expect(byId(page(), 'o6')).toBeUndefined();
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: [] });
    expect(doc.undoLabel).toBe('Delete Text');
  });

  it('restyles only the text boxes among the objects given, and only those that differ', async () => {
    const { doc, page } = await open();
    // o2 is bold already. o3 is not. o5 is a shape.
    run(doc, edit.restyleText(page(), ['o2', 'o3', 'o5'], { bold: true }, measureText));
    expect(byId<TextObject>(page(), 'o3').bold).toBe(true);
    expect(byId(page(), 'o5')).not.toHaveProperty('bold');
    doc.undo();
    expect(doc.canUndo).toBe(false);

    expect(edit.restyleText(page(), ['o2'], { bold: true }, measureText)).toBeNull();
  });

  it('saves a hugging box at the width its words take in their new formatting', async () => {
    const { doc, page } = await open();
    // o2 hugs 14 letters. At 28 points they measure 196 wide here, and at 14 points, 98.
    run(doc, edit.restyleText(page(), ['o2'], { fontSize: 14 }, measureText));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ fontSize: 14, width: 98 });
    doc.undo();
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ fontSize: 28, width: 190 });
  });

  it('leaves the width of a box that wraps alone when its formatting changes', async () => {
    const { doc, page } = await open();
    run(doc, edit.restyleText(page(), ['o4'], { fontSize: 30 }, measureText));
    expect(byId<TextObject>(page(), 'o4')).toMatchObject({ fontSize: 30, width: 190 });
  });

  it('leaves a box saved the old way, with `autoWidth` false, as it is until its width or its fit is changed', async () => {
    const { doc, page } = await open();
    // A lesson from before a wrapping box was saved one way: o4 says that it does not hug its words.
    doc.execute(updateObject('p1', 'o4', { autoWidth: false }));
    const old = (): TextObject => byId<TextObject>(page(), 'o4');
    expect(old().autoWidth).toBe(false);

    // Moved, restyled and typed in, it is still saved the way it was.
    run(doc, edit.moveObjects(page(), ['o4'], 10, 10, measureText));
    run(doc, edit.restyleText(page(), ['o4'], { bold: true }, measureText));
    run(doc, edit.editText(page(), old(), 'Other words', textStyleOf(old()), 99));
    run(doc, edit.setFrameField(page(), old(), 'x', 300, measureText));
    expect(old()).toMatchObject({ x: 300, width: 190, autoWidth: false });
    // The width it has, typed again, is nothing to do.
    expect(edit.setFrameField(page(), old(), 'width', 190, measureText)).toBeNull();

    // Given another width, it is saved the one way a wrapping box now is.
    run(doc, edit.setFrameField(page(), old(), 'width', 200, measureText));
    expect(old().width).toBe(200);
    expect(old()).not.toHaveProperty('autoWidth');
    doc.undo();
    expect(old().autoWidth).toBe(false);
    // So is one whose handle is dragged.
    run(doc, edit.resizeObject(page(), old(), 'right', [540, 0], false, measureText));
    expect(old()).not.toHaveProperty('autoWidth');
    doc.undo();
    // Told to wrap, it wraps already: nothing to do, and it is left as it was saved.
    expect(edit.setFitsWidth(page(), old(), false, measureText)).toBeNull();
    // Told to hug its words and then to wrap, it is saved the one way.
    run(doc, edit.setFitsWidth(page(), old(), true, measureText));
    run(doc, edit.setFitsWidth(page(), old(), false, measureText));
    expect(old()).not.toHaveProperty('autoWidth');
  });

  it('has nothing to do for a box told to do what it does already', async () => {
    const { page, second } = await open();
    // o4 wraps. o14 hugs its words, but is saved 400 wide where they measure 396: that is put right.
    expect(edit.setFitsWidth(page(), byId<TextObject>(page(), 'o4'), false, measureText)).toBeNull();
    expect(edit.setFitsWidth(second(), byId<TextObject>(second(), 'o14'), true, measureText)).not.toBeNull();
    // o6 hugs its 23 letters, which at 18 points measure 207 here, though it is saved 200 wide.
    const o6 = byId<TextObject>(page(), 'o6');
    expect(edit.setFitsWidth(page(), { ...o6, width: 207 }, true, measureText)).toBeNull();
  });

  it('makes a box hug its words, or wrap, and a box that wraps carries no field for it', async () => {
    const { doc, page } = await open();
    run(doc, edit.setFitsWidth(page(), byId<TextObject>(page(), 'o2'), false, measureText));
    expect(byId(page(), 'o2')).not.toHaveProperty('autoWidth');
    run(doc, edit.setFitsWidth(page(), byId<TextObject>(page(), 'o4'), true, measureText));
    expect(byId<TextObject>(page(), 'o4').autoWidth).toBe(true);
  });

  it('saves a box told to hug its words at the width they measure, and not the width it wrapped at', async () => {
    const { doc, page } = await open();
    // o4 wraps at 190. Its longer line is 14 letters, which at 16 points measure 112 here.
    run(doc, edit.setFitsWidth(page(), byId<TextObject>(page(), 'o4'), true, measureText));
    expect(byId<TextObject>(page(), 'o4')).toMatchObject({ width: 112, autoWidth: true });
    // Told to wrap again, it wraps at the width it then has.
    run(doc, edit.setFitsWidth(page(), byId<TextObject>(page(), 'o4'), false, measureText));
    expect(byId<TextObject>(page(), 'o4').width).toBe(112);
    expect(byId(page(), 'o4')).not.toHaveProperty('autoWidth');
  });
});

describe('shapes', () => {
  it('adds a shape on top of the middle layer, with its fields in the saved order', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    run(doc, edit.addShape(page(), id, { ...DEFAULT_SHAPE_STYLE, shape: 'ellipse' }, { x: 10, y: 20, width: 30, height: 40 }));

    const added = byId<ShapeObject>(page(), id);
    expect(added).toMatchObject({ type: 'shape', layer: 'middle', z: 8, shape: 'ellipse', x: 10, y: 20, width: 30, height: 40 });
    expect(Object.keys(added)).toEqual(['id', 'type', 'layer', 'z', 'shape', 'fill', 'stroke', 'strokeWidth', 'x', 'y', 'width', 'height']);
    expect(doc.undoLabel).toBe('Add Shape');
  });

  it('saves a drawn shape on the hundredths of a point, wherever the drag that drew it went', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    const dragged = { x: 52.45714285714286, y: 188.84571428571428, width: 96.17142857142858, height: 61.19999999999999 };
    run(doc, edit.addShape(page(), id, DEFAULT_SHAPE_STYLE, dragged));
    expect(byId<ShapeObject>(page(), id)).toMatchObject({ x: 52.46, y: 188.85, width: 96.17, height: 61.2 });
    // A line's far end can be up or to the left of its start, and one drawn level runs exactly nothing down.
    const line = doc.newId('o');
    run(doc, edit.addShape(page(), line, { ...DEFAULT_SHAPE_STYLE, shape: 'line' }, { x: 240.004, y: 340, width: -160.006, height: -0.001 }));
    expect(byId<ShapeObject>(page(), line)).toEqual(expect.objectContaining({ x: 240, y: 340, width: -160, height: 0 }));
  });

  it('rounds the edges of a drawn shape and measures its size between them, so its far edge is where the drag ended', async () => {
    const { doc, page } = await open();
    // Dragged to the right edge of a page 612 across. Its left edge and its width each round up.
    const id = doc.newId('o');
    run(doc, edit.addShape(page(), id, DEFAULT_SHAPE_STYLE, { x: 100.625, y: 20.004, width: 511.375, height: 40.002 }));
    const drawn = byId<ShapeObject>(page(), id);
    expect(drawn).toMatchObject({ x: 100.63, y: 20, width: 511.37, height: 40.01 });
    expect(drawn.x + drawn.width).toBe(612);
    // A line that runs back from the edge ends where the drag did, on the hundredths.
    const line = doc.newId('o');
    run(doc, edit.addShape(page(), line, { ...DEFAULT_SHAPE_STYLE, shape: 'line' }, { x: 612, y: 60, width: -511.375, height: 0 }));
    expect(byId<ShapeObject>(page(), line)).toMatchObject({ x: 612, width: -511.37, height: 0 });
    // A box that is on the hundredths already is saved as it is.
    const exact = doc.newId('o');
    run(doc, edit.addShape(page(), exact, DEFAULT_SHAPE_STYLE, { x: 69.95, y: 188.84, width: 96.17, height: 36.72 }));
    expect(byId<ShapeObject>(page(), exact)).toMatchObject({ x: 69.95, y: 188.84, width: 96.17, height: 36.72 });
  });

  it('restyles only the shapes among the objects given, and only those that differ', async () => {
    const { doc, page } = await open();
    run(doc, edit.restyleShapes(page(), ['o2', 'o5', 'o7'], { stroke: '#c0392b' }));
    expect(byId<ShapeObject>(page(), 'o5').stroke).toBe('#c0392b');
    expect(byId(page(), 'o2')).not.toHaveProperty('stroke');
    // o7 had that outline already, so one shape changed and it is a single step.
    expect(doc.undoLabel).toBe('Change Shape');
    expect(edit.restyleShapes(page(), ['o7'], { stroke: '#c0392b' })).toBeNull();
  });

  it('labels a shape, and takes the label off again when it is emptied', async () => {
    const { doc, page } = await open();
    run(doc, edit.labelShapes(page(), ['o7'], 'Circuit'));
    expect(byId<ShapeObject>(page(), 'o7').label).toBe('Circuit');
    run(doc, edit.labelShapes(page(), ['o7'], ''));
    expect(byId(page(), 'o7')).not.toHaveProperty('label');
    expect(edit.labelShapes(page(), ['o7'], '')).toBeNull();
  });
});

describe('ink', () => {
  const pen = { color: '#0b6e8f', width: 6 };
  const points: Array<[number, number, number]> = [[10, 10, 0.5], [60, 20, 0.5]];

  it('draws permanent ink as an object on top of the upper layer, with its fields in the saved order', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    run(doc, edit.drawStroke(page(), id, 'permanent', pen, points));

    const stroke = byId<InkObject>(page(), id);
    expect(stroke).toEqual({ id, type: 'ink', layer: 'upper', z: 3, color: '#0b6e8f', width: 6, points });
    expect(Object.keys(stroke)).toEqual(['id', 'type', 'layer', 'z', 'color', 'width', 'points']);
    expect(doc.undoLabel).toBe('Draw');
  });

  it('draws class ink as an ink object on top of the class layer, with its fields in the same order', async () => {
    const { doc, page } = await open();
    const id = doc.newId('k');
    expect(id).toBe('k3');
    run(doc, edit.drawStroke(page(), id, 'class', pen, points));

    const stroke = byId<InkObject>(page(), id);
    // Above k1, k2 and the shape drawn in class.
    expect(stroke).toEqual({ id, type: 'ink', layer: 'class', z: 3, color: '#0b6e8f', width: 6, points });
    expect(Object.keys(stroke)).toEqual(['id', 'type', 'layer', 'z', 'color', 'width', 'points']);
    expect(page().objects.at(-1)).toBe(stroke);
    expect(doc.undoLabel).toBe('Draw');
  });

  it('finds what an eraser leaves of the strokes it touches: class ink always, permanent ink only when asked', async () => {
    const { page } = await open();
    const nothing: Rubbed = new Map();
    // Across the highlighter o11, which runs along y = 136 and is 14 wide: a reach of 11 each way along it.
    const left = edit.rubbedBy(page(), nothing, [150, 120], [150, 150], 4, true);
    expect([...left]).toEqual([['o11', [[[100, 136, 0.5], [139, 136, 0.5]], [[161, 136, 0.5], [200, 136, 0.5], [296, 137, 0.5]]]]]);
    expect(edit.rubbedBy(page(), nothing, [150, 120], [150, 150], 4, false)).toBe(nothing);
    // Across the class ink k1.
    expect([...edit.rubbedBy(page(), nothing, [420, 300], [420, 350], 4, false).keys()]).toEqual(['k1']);
    expect([...edit.rubbedBy(page(), nothing, [420, 300], [420, 350], 4, true).keys()]).toEqual(['k1']);
    // Nowhere near anything.
    expect(edit.rubbedBy(page(), nothing, [5, 5], [6, 6], 4, true)).toBe(nothing);
  });

  it('goes on from what the eraser has left so far, and leaves that as it was given', async () => {
    const { page } = await open();
    const once = edit.rubbedBy(page(), new Map(), [150, 120], [150, 150], 4, true);
    const twice = edit.rubbedBy(page(), once, [250, 120], [250, 150], 4, true);
    expect(twice.get('o11')).toHaveLength(3);
    expect(once.get('o11')).toHaveLength(2);
    // A pass that touches nothing more gives back the very same record.
    expect(edit.rubbedBy(page(), twice, [150, 120], [150, 150], 4, true)).toBe(twice);
  });

  it('never finds a shape drawn in class: an eraser takes only ink', async () => {
    const { page } = await open();
    const nothing: Rubbed = new Map();
    // Across the middle of the shape o19, and nothing else.
    expect(edit.rubbedBy(page(), nothing, [470, 680], [500, 680], 4, false)).toBe(nothing);
    expect(edit.rubbedBy(page(), nothing, [470, 680], [500, 680], 4, true)).toBe(nothing);
  });

  it('rubs out the middle of a stroke and leaves two: the first is the stroke itself, and the second is as it is in all but its id and its points', async () => {
    const { doc, page } = await open();
    const before = byId<InkObject>(page(), 'o11');
    const ids: string[] = [];
    const newId = (prefix: 'o' | 'k'): string => ids[ids.push(doc.newId(prefix)) - 1]!;
    run(doc, edit.rubOut(page(), rubbedAlong(page(), [[150, 120], [150, 150]], 4, true), newId));

    expect(ids).toEqual(['o20']);
    expect(byId(page(), 'o11')).toEqual({ ...before, points: [[100, 136, 0.5], [139, 136, 0.5]] });
    const second = byId<InkObject>(page(), 'o20');
    expect(second).toEqual({ ...before, id: 'o20', points: [[161, 136, 0.5], [200, 136, 0.5], [296, 137, 0.5]] });
    expect(Object.keys(second)).toEqual(Object.keys(before));
    // It is drawn where the stroke was among the rest: straight after it, and under the shape that was over it.
    expect(drawOrder(page().objects.filter((object) => object.layer === 'upper')).map((object) => object.id)).toEqual(['o10', 'o11', 'o20', 'o12']);
    expect(doc.undoLabel).toBe('Erase');
    doc.undo();
    expect(byId(page(), 'o11')).toBe(before);
    expect(doc.canUndo).toBe(false);
  });

  it('rubs out of class ink and permanent ink together as one step, and takes a stroke that has nothing left', async () => {
    const { doc, page } = await open();
    // Down through k1 where it crosses x = 420, on down the page, and across the dot k2 and the wave o10.
    const rubbed = rubbedAlong(page(), [[420, 300], [420, 350], [520, 700], [300, 640]], 10, true);
    expect([...rubbed.keys()].sort()).toEqual(['k1', 'k2', 'o10']);
    run(doc, edit.rubOut(page(), rubbed, (prefix) => doc.newId(prefix)));

    expect(byId(page(), 'k2')).toBeUndefined();
    // A part of class ink is class ink, with an id of that kind.
    expect(byId(page(), 'k3')).toMatchObject({ type: 'ink', layer: 'class', z: 0, color: '#0b6e8f', width: 6 });
    // Each part is straight after the stroke it was part of.
    const ids = page().objects.map((object) => object.id);
    expect(ids[ids.indexOf('k1') + 1]).toBe('k3');
    expect(ids[ids.indexOf('o10') + 1]).toBe('o20');
    expect(byId(page(), 'o20')).toMatchObject({ type: 'ink', layer: 'upper', z: 0 });
    expect(doc.undoLabel).toBe('Erase');
    doc.undo();
    expect(byId(page(), 'k2')).toBeDefined();
    expect(byId(page(), 'k3')).toBeUndefined();
    expect(doc.canUndo).toBe(false);
  });

  it('has a button that showed a stroke show both parts of it, and a hidden stroke’s parts start hidden', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setTapTarget(page(), byId(page(), 'o5'), 'o11', true)!);
    doc.execute(edit.setStartsHidden(page(), 'o11', true)!);
    run(doc, edit.rubOut(page(), rubbedAlong(page(), [[150, 120], [150, 150]], 4, true), (prefix) => doc.newId(prefix)));
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6', 'o11', 'o20'] });
    expect(byId(page(), 'o20').hidden).toBe(true);
  });

  it('rubs out nothing when no stroke was touched, or the strokes touched are as they were', async () => {
    const { doc, page } = await open();
    const newId = (): string => doc.newId('o');
    expect(edit.rubOut(page(), new Map(), newId)).toBeNull();
    expect(edit.rubOut(page(), new Map([['not-here', []]]), newId)).toBeNull();
    expect(edit.rubOut(page(), new Map([['o11', [byId<InkObject>(page(), 'o11').points]]]), newId)).toBeNull();
    // Nor from anything but ink, whatever is said to be left of it.
    expect(edit.rubOut(page(), new Map([['o12', []]]), newId)).toBeNull();
    expect(doc.newId('o')).toBe('o20');
  });

  it('wipes the ink off the class layer, leaving a shape drawn in class, and has nothing to do on a page with none', async () => {
    const { doc, page, second } = await open();
    run(doc, edit.wipeClassInk(page()));
    expect(doc.undoLabel).toBe('Clear Class Ink');
    expect(page().objects.filter((object) => object.layer === 'class').map((object) => object.id)).toEqual(['o19']);
    expect(edit.wipeClassInk(page())).toBeNull();
    expect(edit.wipeClassInk(second())).toBeNull();
    doc.undo();
    expect(page().objects.filter((object) => object.layer === 'class').map((object) => object.id)).toEqual(['k1', 'k2', 'o19']);
  });

  it('wipes no permanent ink', async () => {
    const { doc, page } = await open();
    doc.execute(edit.wipeClassInk(page())!);
    expect(page().objects.filter((object) => object.type === 'ink').map((object) => object.id)).toEqual(['o10', 'o11']);
  });
});

describe('shapes drawn in class', () => {
  const box = { x: 100, y: 100, width: 40, height: 30 };

  it('go on top of the class layer, with their fields in the order of any other shape', async () => {
    const { doc, page } = await open();
    const id = doc.newId('o');
    run(doc, edit.addShape(page(), id, DEFAULT_SHAPE_STYLE, box, true));
    const shape = byId<ShapeObject>(page(), id);
    expect(shape).toEqual({ id, type: 'shape', layer: 'class', z: 3, ...DEFAULT_SHAPE_STYLE, ...box });
    expect(Object.keys(shape)).toEqual(['id', 'type', 'layer', 'z', 'shape', 'fill', 'stroke', 'strokeWidth', 'x', 'y', 'width', 'height']);
    expect(doc.undoLabel).toBe('Add Shape');
  });

  it('are moved by a drag while teaching, as they were never prepared anywhere', async () => {
    const { doc, page } = await open();
    run(doc, edit.moveInClass(page(), ['o19', 'o5'], 10.004, -20, measureText));
    // The shape drawn in class really moves. The prepared button keeps its place, and is moved in class.
    expect(byId<ShapeObject>(page(), 'o19')).toMatchObject({ x: 460, y: 630 });
    expect(byId(page(), 'o19')).not.toHaveProperty('movedInClass');
    expect(byId<ShapeObject>(page(), 'o5')).toMatchObject({ x: 100, y: 320, movedInClass: [10, -20] });
    expect(doc.undoLabel).toBe('Move');
  });

  it('are cut short near the page’s edge as any drag in class is, with their middle thirty points in from it', async () => {
    const { doc, page } = await open();
    // It is 80 wide, so its middle is 40 from its left side.
    doc.execute(edit.moveInClass(page(), ['o19'], 1000, 0, measureText)!);
    expect(byId<ShapeObject>(page(), 'o19').x).toBe(612 - 30 - 40);
    // And it goes as far off the left edge as it does off the right.
    doc.execute(edit.moveInClass(page(), ['o19'], -5000, 0, measureText)!);
    expect(byId<ShapeObject>(page(), 'o19').x).toBe(30 - 40);
  });
});
describe('moving and arranging', () => {
  it('moves text, shapes and ink together by one amount, to a hundredth of a point', async () => {
    const { doc, page } = await open();
    run(doc, edit.moveObjects(page(), ['o11', 'o2', 'o1'], 10.004, -5.005, measureText));

    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ x: 110, y: 117 });
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 100, y: 105 });
    expect(byId<InkObject>(page(), 'o11').points[0]).toEqual([110, 131, 0.5]);
    expect(doc.undoLabel).toBe('Move');
    doc.undo();
    expect(doc.canUndo).toBe(false);
  });

  it('has nothing to move when none of the objects is on the page', async () => {
    const { page } = await open();
    expect(edit.moveObjects(page(), ['o13'], 5, 5, measureText)).toBeNull();
    expect(edit.moveObjects(page(), [], 5, 5, measureText)).toBeNull();
  });

  it('moves objects off the page as a drag does, and cuts the move short so that none is more than a page clear of it', async () => {
    const { doc, page } = await open();
    // The page is 612 wide. o12 is at x 430 and o7 at 320, so o12 is a page's width clear of it first, 794 on.
    run(doc, edit.moveObjects(page(), ['o7', 'o12'], 5000, 0, measureText));
    expect(byId<ShapeObject>(page(), 'o12').x).toBe(1224);
    expect(byId<ShapeObject>(page(), 'o7').x).toBe(1114);
    // Already as far as they can go, so there is nothing to do and nothing to undo.
    expect(edit.moveObjects(page(), ['o7', 'o12'], 50, 0, measureText)).toBeNull();
    // And back no further than a page clear to the left and above, which goes by its far side: it is 60 each way.
    run(doc, edit.moveObjects(page(), ['o12'], -5000, -5000, measureText));
    expect(byId<ShapeObject>(page(), 'o12')).toMatchObject({ x: -672, y: -852 });
  });

  it('has nothing to do when asked to move objects by no amount', async () => {
    const { page } = await open();
    expect(edit.moveObjects(page(), ['o2', 'o7'], 0, 0, measureText)).toBeNull();
  });

  it('lines objects up by an edge, using the measured size of text', async () => {
    const { doc, page } = await open();
    // o4 is text 190 wide ending at 510. o7 ends at 490. o12 ends at 490.
    run(doc, edit.alignObjects(page(), ['o4', 'o7', 'o12'], 'right', measureText));
    expect(byId<ShapeObject>(page(), 'o7').x + 170).toBe(510);
    expect(byId<ShapeObject>(page(), 'o12').x + 60).toBe(510);
    expect(byId<TextObject>(page(), 'o4').x).toBe(320);
    expect(doc.undoLabel).toBe('Align');
  });

  it('has nothing to line up when the objects already are, or there is only one', async () => {
    const { page } = await open();
    expect(edit.alignObjects(page(), ['o7', 'o12'], 'right', measureText)).toBeNull();
    expect(edit.alignObjects(page(), ['o7'], 'left', measureText)).toBeNull();
  });

  /** Where the middle of the space these objects cover is, across and down the page. */
  const middleOfAll = (page: Page, ids: readonly string[]): [number, number] => {
    const all = boundsOfAll(measure(ids.map((id) => byId(page, id)), page, measureText));
    return [all.left + all.width / 2, all.top + all.height / 2];
  };

  it('centres one object on the page, across it or down it, and moves it no other way', async () => {
    const { doc, page } = await open();
    const [width, height] = page().size;
    const { y } = byId<ShapeObject>(page(), 'o7');

    run(doc, edit.centreOnPage(page(), ['o7'], 'horizontal', measureText));
    expect(middleOfAll(page(), ['o7'])[0]).toBeCloseTo(width / 2, 2);
    expect(byId<ShapeObject>(page(), 'o7').y).toBe(y);
    expect(doc.undoLabel).toBe('Center on Page');

    const { x } = byId<ShapeObject>(page(), 'o7');
    run(doc, edit.centreOnPage(page(), ['o7'], 'vertical', measureText));
    expect(middleOfAll(page(), ['o7'])[1]).toBeCloseTo(height / 2, 2);
    expect(byId<ShapeObject>(page(), 'o7').x).toBe(x);
  });

  it('centres several objects as one block, each as far from the others as it was', async () => {
    const { doc, page } = await open();
    const ids = ['o1', 'o7', 'o12'];
    const before = ids.map((id) => byId<ShapeObject>(page(), id));

    run(doc, edit.centreOnPage(page(), ids, 'horizontal', measureText));
    expect(middleOfAll(page(), ids)[0]).toBeCloseTo(page().size[0] / 2, 2);
    const after = ids.map((id) => byId<ShapeObject>(page(), id));
    const moved = after.map((object, index) => toHundredths(object.x - before[index]!.x));
    expect(new Set(moved).size).toBe(1);
    expect(moved[0]).not.toBe(0);
    expect(after.map((object) => object.y)).toEqual(before.map((object) => object.y));
    // One step, undone all together.
    doc.undo();
    expect(ids.map((id) => byId<ShapeObject>(page(), id).x)).toEqual(before.map((object) => object.x));
  });

  it('centres a turned object by the rectangle it covers as it is drawn', async () => {
    const { doc, page } = await open();
    run(doc, edit.setAngle(page(), byId(page(), 'o7'), 30, measureText));
    run(doc, edit.centreOnPage(page(), ['o7'], 'horizontal', measureText));
    run(doc, edit.centreOnPage(page(), ['o7'], 'vertical', measureText));
    const [across, down] = middleOfAll(page(), ['o7']);
    expect(across).toBeCloseTo(page().size[0] / 2, 1);
    expect(down).toBeCloseTo(page().size[1] / 2, 1);
    expect(byId<ShapeObject>(page(), 'o7').rotation).toBe(30);
  });

  it('centres the members of a group together, as the group', async () => {
    const { doc, page } = await open();
    run(doc, edit.groupObjects(page(), ['o1', 'o12'], () => 'g9'));
    const apart = byId<ShapeObject>(page(), 'o12').x - byId<ShapeObject>(page(), 'o1').x;
    run(doc, edit.centreOnPage(page(), ['o1', 'o12'], 'horizontal', measureText));
    expect(middleOfAll(page(), ['o1', 'o12'])[0]).toBeCloseTo(page().size[0] / 2, 2);
    expect(byId<ShapeObject>(page(), 'o12').x - byId<ShapeObject>(page(), 'o1').x).toBeCloseTo(apart, 2);
  });

  it('has nothing to centre when the objects already are, or there are none', async () => {
    const { doc, page } = await open();
    expect(edit.centreOnPage(page(), [], 'horizontal', measureText)).toBeNull();
    run(doc, edit.centreOnPage(page(), ['o1', 'o7'], 'vertical', measureText));
    expect(edit.centreOnPage(page(), ['o1', 'o7'], 'vertical', measureText)).toBeNull();
  });

  it('spaces three objects out evenly, and has nothing to do for two', async () => {
    const { doc, page } = await open();
    run(doc, edit.distributeObjects(page(), ['o1', 'o5', 'o9'], 'vertical', measureText));
    const [top, middle, bottom] = ['o1', 'o5', 'o9'].map((id) => byId<ShapeObject>(page(), id));
    expect(middle!.y - (top!.y + top!.height)).toBeCloseTo(bottom!.y - (middle!.y + middle!.height), 2);
    expect(doc.undoLabel).toBe('Distribute');

    expect(edit.distributeObjects(page(), ['o1', 'o9'], 'vertical', measureText)).toBeNull();
  });

  it('sets a typed number, as a move or a resize', async () => {
    const { doc, page } = await open();
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'x', 12, measureText));
    expect(doc.undoLabel).toBe('Move');
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'height', 80, measureText));
    expect(doc.undoLabel).toBe('Resize');
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 12, height: 80 });

    // A width typed for a text box is one it wraps at from then on, which it says by carrying no field.
    run(doc, edit.setFrameField(page(), byId(page(), 'o2'), 'width', 240, measureText));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ width: 240 });
    expect(byId<TextObject>(page(), 'o2')).not.toHaveProperty('autoWidth');
  });

  it('measures again a text box that hugs its words when it is moved across, as the page’s edge wraps it', async () => {
    const { doc, second } = await open();
    // The heading is 80 across a page 792 wide, and its words measure 396.
    // Moved 400 further, it has only 312 before the edge, and wraps there.
    run(doc, edit.moveObjects(second(), ['o14'], 400, 0, measureText));
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 480, width: 312, autoWidth: true });
    // Moved back, it has the room for its words again.
    run(doc, edit.moveObjects(second(), ['o14'], -400, 0, measureText));
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 80, width: 396 });
    // So does a box placed by typing its X, or lined up with others.
    run(doc, edit.setFrameField(second(), byId(second(), 'o14'), 'x', 500, measureText));
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 500, width: 292 });
    run(doc, edit.alignObjects(second(), ['o14', 'o15'], 'left', measureText));
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 100, width: 396 });
  });

  it('does not measure a box moved only up or down, or one that wraps at a width of its own', async () => {
    const { doc, second } = await open();
    // Saved 400 wide, though its words measure 396 here: nothing that could change how it wraps has happened.
    run(doc, edit.moveObjects(second(), ['o14'], 0, 30, measureText));
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ y: 120, width: 400 });
    run(doc, edit.setFrameField(second(), byId(second(), 'o14'), 'y', 60, measureText));
    expect(byId<TextObject>(second(), 'o14').width).toBe(400);
    run(doc, edit.moveObjects(second(), ['o17'], 250, 0, measureText));
    expect(byId<TextObject>(second(), 'o17')).toMatchObject({ x: 650, width: 300 });
  });

  it('has no typed number to set for ink, and nothing to do when the number typed is the one it has', async () => {
    const { page } = await open();
    expect(edit.setFrameField(page(), byId(page(), 'o10'), 'x', 12, measureText)).toBeNull();
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'width', 430, measureText)).toBeNull();
    expect(edit.setFrameField(page(), byId(page(), 'o3'), 'y', 200, measureText)).toBeNull();
  });

  it('makes a shape typed thinner than a shape can be as thin as it can be', async () => {
    const { doc, page } = await open();
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'width', -5, measureText));
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 90, width: 1, height: 60 });
    // A line's width is how far across its end is, which can be nothing or less.
    run(doc, edit.setFrameField(page(), byId(page(), 'o8'), 'width', -5, measureText));
    expect(byId<ShapeObject>(page(), 'o8')).toMatchObject({ width: -5, height: -110 });
  });

  it('makes a text box whose width is typed wrap there, even at the width it has, and does not measure it again', async () => {
    const { doc, page } = await open();
    // The heading hugs its words, which measure 196 here though it is saved 190 wide.
    run(doc, edit.setFrameField(page(), byId(page(), 'o2'), 'width', 190, measureText));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ width: 190 });
    expect(byId<TextObject>(page(), 'o2')).not.toHaveProperty('autoWidth');
    expect(doc.undoLabel).toBe('Resize');
  });
});

describe('resizing by a handle', () => {
  it('resizes a rectangle by a corner, as one step that can be undone', async () => {
    const { doc, page } = await open();
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [400.004, 200], false, measureText));
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 90, y: 110, width: 310, height: 90 });
    expect(doc.undoLabel).toBe('Resize');

    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'top-left', [190, 140], true, measureText));
    // With its proportions kept: 210 of its 310 across, and so the same part of its 90 down, from the corner opposite.
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 190, y: 139.03, width: 210, height: 60.97 });
  });

  it('moves one end of a line and leaves the other', async () => {
    const { doc, page } = await open();
    run(doc, edit.resizeObject(page(), byId(page(), 'o8'), 'end', [150, 450], false, measureText));
    expect(byId<ShapeObject>(page(), 'o8')).toMatchObject({ x: 290, y: 520, width: -140, height: -70 });
    run(doc, edit.resizeObject(page(), byId(page(), 'o8'), 'start', [300, 500], false, measureText));
    expect(byId<ShapeObject>(page(), 'o8')).toMatchObject({ x: 300, y: 500, width: -150, height: -50 });
  });

  it('gives a text box a width to wrap at, as typing one does, whether or not it hugged its words', async () => {
    const { doc, page } = await open();
    // The heading hugs its words, which are drawn from 100 to 296 here.
    run(doc, edit.resizeObject(page(), byId(page(), 'o2'), 'right', [350, 0], false, measureText));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ x: 100, width: 250 });
    expect(byId<TextObject>(page(), 'o2')).not.toHaveProperty('autoWidth');
    doc.undo();
    run(doc, edit.setFrameField(page(), byId(page(), 'o2'), 'width', 250, measureText));
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ x: 100, width: 250 });
    expect(byId<TextObject>(page(), 'o2')).not.toHaveProperty('autoWidth');

    run(doc, edit.resizeObject(page(), byId(page(), 'o3'), 'left', [80, 0], false, measureText));
    const wrapping = byId<TextObject>(page(), 'o3');
    expect(wrapping).toMatchObject({ x: 80, y: 200, width: 200 });
    expect(wrapping).not.toHaveProperty('height');
  });

  it('keeps the handle within a page of the page, and the object no smaller than it can be', async () => {
    const { doc, page } = await open();
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'right', [5000, 0], false, measureText));
    // A page's width off the right of a page 612 across is 1224.
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 90, width: 1134 });
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'right', [-5000, 0], false, measureText));
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ x: 90, width: 1 });
    run(doc, edit.resizeObject(page(), byId(page(), 'o3'), 'right', [0, 0], false, measureText));
    expect(byId<TextObject>(page(), 'o3')).toMatchObject({ x: 100, width: 10 });
  });

  it('has nothing to do for a handle left where it is, for ink, or for a handle the object does not have', async () => {
    const { page } = await open();
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [520, 170], false, measureText)).toBeNull();
    expect(edit.resizeObject(page(), byId(page(), 'o8'), 'end', [100, 410], false, measureText)).toBeNull();
    expect(edit.resizeObject(page(), byId(page(), 'o10'), 'right', [300, 300], false, measureText)).toBeNull();
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'end', [300, 300], false, measureText)).toBeNull();
  });
});

describe('layers and order', () => {
  const order = (page: Page, layer: string): string[] =>
    page.objects
      .filter((object) => object.layer === layer)
      .sort((a, b) => b.z - a.z)
      .map((object) => object.id);

  it('drops objects at a place in another layer', async () => {
    const { doc, page } = await open();
    run(doc, edit.restackObjects(page(), ['o2'], 'upper', 1));
    expect(order(page(), 'upper')).toEqual(['o12', 'o2', 'o11', 'o10']);
    expect(doc.undoLabel).toBe('Reorder');
  });

  it('sends objects to the top of another layer', async () => {
    const { doc, page } = await open();
    run(doc, edit.sendToLayer(page(), ['o8'], 'base'));
    expect(order(page(), 'base')).toEqual(['o8', 'o1']);
    expect(doc.undoLabel).toBe('Change Layer');
  });

  it('brings an object to the front of its layer, and has nothing to do once it is there', async () => {
    const { doc, page } = await open();
    run(doc, edit.shiftObjects(page(), ['o2'], 'front'));
    expect(order(page(), 'middle')[0]).toBe('o2');
    expect(edit.shiftObjects(page(), ['o2'], 'front')).toBeNull();
  });

  it('moves nothing onto the class layer, which is filled only in class', async () => {
    const { page } = await open();
    expect(edit.restackObjects(page(), ['o2'], 'class', 0)).toBeNull();
    expect(edit.sendToLayer(page(), ['o2'], 'class')).toBeNull();
    // Nor reorders it: rows cannot be dropped into it.
    expect(edit.restackObjects(page(), ['o19'], 'class', 2)).toBeNull();
  });

  it('keeps a shape drawn in class by moving it down to a prepared layer, where it is an ordinary object', async () => {
    const { doc, page } = await open();
    run(doc, edit.restackObjects(page(), ['o19'], 'middle', 0));
    expect(order(page(), 'middle')[0]).toBe('o19');
    expect(order(page(), 'class')).toEqual(['k2', 'k1']);
    expect(byId<ShapeObject>(page(), 'o19')).toMatchObject({ x: 450, y: 650, layer: 'middle' });
    expect(doc.undoLabel).toBe('Reorder');

    run(doc, edit.sendToLayer(page(), ['k2'], 'upper'));
    expect(order(page(), 'upper')[0]).toBe('k2');
  });

  it('keeps all the class ink at once, as one step, in the order it was drawn', async () => {
    const { doc, page } = await open();
    run(doc, edit.restackObjects(page(), ['k1', 'k2'], 'upper', 0));
    expect(order(page(), 'upper')).toEqual(['k2', 'k1', 'o12', 'o11', 'o10']);
    expect(order(page(), 'class')).toEqual(['o19']);
    doc.undo();
    expect(order(page(), 'class')).toEqual(['o19', 'k2', 'k1']);
    expect(doc.canUndo).toBe(false);
  });
});

describe('removing, hiding and tap actions', () => {
  it('deletes objects and takes them off the buttons that showed them, and undo puts both back', async () => {
    const { doc, page } = await open();
    run(doc, edit.deleteObjects(page(), ['o7', 'o6']));
    expect(byId(page(), 'o7')).toBeUndefined();
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: [] });
    expect(byId(page(), 'o9').onTap).toEqual({ toggle: ['o8'] });
    expect(doc.undoLabel).toBe('Delete');

    doc.undo();
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });
    expect(byId(page(), 'o9').onTap).toEqual({ toggle: ['o7', 'o8'] });
  });

  it('has nothing to delete when none of the objects is on the page', async () => {
    const { page } = await open();
    expect(edit.deleteObjects(page(), [])).toBeNull();
    expect(edit.deleteObjects(page(), ['o13', 'gone'])).toBeNull();
  });

  it('hides an object at the start, and a shown object carries no field for it', async () => {
    const { doc, page } = await open();
    run(doc, edit.setStartsHidden(page(), 'o2', true));
    expect(byId(page(), 'o2').hidden).toBe(true);
    expect(doc.undoLabel).toBe('Hide at Start');

    run(doc, edit.setStartsHidden(page(), 'o6', false));
    expect(byId(page(), 'o6')).not.toHaveProperty('hidden');
    expect(doc.undoLabel).toBe('Show at Start');
  });

  it('gives a button something to show, and takes its action away with its last target', async () => {
    const { doc, page } = await open();
    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o2', true));
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6', 'o2'] });
    expect(doc.undoLabel).toBe('Change Action');

    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o6', false));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o2', false));
    expect(byId(page(), 'o5')).not.toHaveProperty('onTap');
  });

  it('gives no action to a stroke of ink, which takes no tap, and has no object show or hide itself', async () => {
    const { page } = await open();
    // The Action controls offer neither: no list for a stroke, and no row in the list for the object itself.
    expect(edit.setTapTarget(page(), byId(page(), 'o10'), 'o2', true)).toBeNull();
    expect(edit.setTapTarget(page(), byId(page(), 'o5'), 'o5', true)).toBeNull();
  });

  it('still takes a target out of an action that should never have had it', async () => {
    const { doc, page } = await open();
    // As a file made elsewhere could hold them.
    doc.execute(updateObject('p1', 'o10', { onTap: { toggle: ['o2'] } }, 'Made elsewhere'));
    doc.execute(updateObject('p1', 'o5', { onTap: { toggle: ['o5'] } }, 'Made elsewhere'));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o10'), 'o2', false));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o5', false));
    expect(byId(page(), 'o10')).not.toHaveProperty('onTap');
    expect(byId(page(), 'o5')).not.toHaveProperty('onTap');
  });
});

describe('what an object does when it is tapped', () => {
  const lessonOf = (doc: LessonDocument) => doc.lesson;

  it('is made a jump, to a place or to a chosen page by the page’s id', async () => {
    const { doc, page } = await open();
    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'next' }));
    expect(byId(page(), 'o7').jump).toEqual({ to: 'next' });
    expect(doc.undoLabel).toBe('Change Action');

    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'page', page: 'p2' }));
    expect(byId(page(), 'o7').jump).toEqual({ to: 'page', page: 'p2' });
  });

  it('is made a web link', async () => {
    const { doc, page } = await open();
    run(doc, edit.setLink(page(), byId(page(), 'o2'), 'https://example.com/a'));
    expect(byId(page(), 'o2').link).toBe('https://example.com/a');
    expect(doc.undoLabel).toBe('Change Action');
  });

  it('is one thing: a jump takes the place of what it showed and hid, a link of the jump, and a target of the link, each in one step', async () => {
    const { doc, page } = await open();
    const asFirst = JSON.stringify(doc.lesson);

    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o5'), { to: 'last' }));
    expect(Object.keys(byId(page(), 'o5')).slice(-2)).toEqual(['label', 'jump']);
    run(doc, edit.setLink(page(), byId(page(), 'o5'), 'https://example.com/'));
    expect(Object.keys(byId(page(), 'o5')).slice(-2)).toEqual(['label', 'link']);
    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o6', true));
    expect(Object.keys(byId(page(), 'o5')).slice(-2)).toEqual(['label', 'onTap']);
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });

    // Three steps, and each undone puts back the action before it, whole.
    doc.undo();
    expect(byId(page(), 'o5')).toMatchObject({ link: 'https://example.com/' });
    expect(byId(page(), 'o5')).not.toHaveProperty('onTap');
    doc.undo();
    expect(byId(page(), 'o5')).toMatchObject({ jump: { to: 'last' } });
    expect(byId(page(), 'o5')).not.toHaveProperty('link');
    doc.undo();
    expect(JSON.stringify(doc.lesson)).toBe(asFirst);
    expect(doc.canUndo).toBe(false);
  });

  it('is taken off whole, whichever it was, and there is nothing to take off an object that does nothing', async () => {
    const { doc, page } = await open();
    run(doc, edit.clearTapAction(page(), byId(page(), 'o5')));
    expect(byId(page(), 'o5')).not.toHaveProperty('onTap');
    expect(doc.undoLabel).toBe('Change Action');
    expect(edit.clearTapAction(page(), byId(page(), 'o5'))).toBeNull();

    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o5'), { to: 'back' }));
    run(doc, edit.clearTapAction(page(), byId(page(), 'o5')));
    expect(byId(page(), 'o5')).not.toHaveProperty('jump');
    run(doc, edit.setLink(page(), byId(page(), 'o5'), 'http://example.com/'));
    run(doc, edit.clearTapAction(page(), byId(page(), 'o5')));
    expect(byId(page(), 'o5')).not.toHaveProperty('link');
  });

  it('leaves one action on an object from elsewhere that held all three', async () => {
    const { doc, page } = await open();
    doc.execute(updateObject('p1', 'o5', { jump: { to: 'next' }, link: 'https://example.com/' }, 'Made elsewhere'));
    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o5'), { to: 'first' }));
    expect(byId(page(), 'o5')).toMatchObject({ jump: { to: 'first' } });
    expect(byId(page(), 'o5')).not.toHaveProperty('onTap');
    expect(byId(page(), 'o5')).not.toHaveProperty('link');
    doc.undo();
    run(doc, edit.clearTapAction(page(), byId(page(), 'o5')));
    for (const field of ['onTap', 'jump', 'link']) expect(byId(page(), 'o5')).not.toHaveProperty(field);
  });

  it('is not changed by a jump or a link it already has', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'page', page: 'p2' })!);
    expect(edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'page', page: 'p2' })).toBeNull();
    doc.execute(edit.setLink(page(), byId(page(), 'o7'), 'https://example.com/')!);
    expect(edit.setLink(page(), byId(page(), 'o7'), 'https://example.com/')).toBeNull();
  });

  it('gives no jump and no link to a stroke of ink, which takes no tap', async () => {
    const { doc, page } = await open();
    expect(edit.setJump(lessonOf(doc), page(), byId(page(), 'o10'), { to: 'next' })).toBeNull();
    expect(edit.setLink(page(), byId(page(), 'o10'), 'https://example.com/')).toBeNull();
    expect(edit.setJump(lessonOf(doc), page(), byId(page(), 'k1'), { to: 'next' })).toBeNull();
  });

  it('gives no jump to a page that is not in the lesson, nor to the page the object is on', async () => {
    const { doc, page } = await open();
    expect(edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'page', page: 'p9' })).toBeNull();
    expect(edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'page', page: 'p1' })).toBeNull();
  });

  it('refuses a link that is not a web address, and leaves the lesson as it was', async () => {
    const { doc, page } = await open();
    const before = JSON.stringify(doc.lesson);
    for (const address of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'example.com', '']) {
      expect(() => doc.execute(edit.setLink(page(), byId(page(), 'o7'), address)!), address).toThrow(CommandError);
    }
    expect(JSON.stringify(doc.lesson)).toBe(before);
  });

  it('works on a locked object, as a button’s targets do', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o7'], true)!);
    run(doc, edit.setJump(lessonOf(doc), page(), byId(page(), 'o7'), { to: 'next' }));
    expect(byId(page(), 'o7')).toMatchObject({ locked: true, jump: { to: 'next' } });
  });
});

describe('a jump to a chosen page, as the pages change', () => {
  async function withJump(): Promise<{ doc: LessonDocument; page: () => Page }> {
    const { doc, page } = await open();
    doc.execute(edit.setJump(doc.lesson, page(), byId(page(), 'o7'), { to: 'page', page: 'p2' })!);
    doc.execute(edit.setJump(doc.lesson, page(), byId(page(), 'o9'), { to: 'last' })!);
    return { doc, page };
  }

  it('is kept by the page’s id when the pages are put in another order', async () => {
    const { doc, page } = await withJump();
    run(doc, edit.movePage(doc.lesson, doc.lesson.pages[1]!, 0));
    expect(doc.lesson.pages.map((each) => each.id)).toEqual(['p2', 'p1']);
    expect(byId(doc.lesson.pages[1]!, 'o7').jump).toEqual({ to: 'page', page: 'p2' });
    void page;
  });

  it('is taken off when its page is deleted, with no other jump touched, and Undo puts the page and the jump back', async () => {
    const { doc, page } = await withJump();
    const before = JSON.stringify(doc.lesson);
    run(doc, edit.deletePage(doc.lesson.pages[1]!));
    expect(byId(page(), 'o7')).not.toHaveProperty('jump');
    expect(byId(page(), 'o9').jump).toEqual({ to: 'last' });
    // Nothing else on the page is a fresh copy: only what held the jump changed.
    doc.undo();
    expect(JSON.stringify(doc.lesson)).toBe(before);
    expect(byId(page(), 'o7').jump).toEqual({ to: 'page', page: 'p2' });
    doc.redo();
    expect(byId(page(), 'o7')).not.toHaveProperty('jump');
  });

  it('is kept by a duplicate, a dragged copy, a paste in its own lesson and a duplicated page', async () => {
    const { doc, page } = await withJump();
    const newId = (kind: 'p' | 'o' | 'g'): string => doc.newId(kind);
    doc.execute(edit.duplicateObjects(page(), ['o7'], newId, measureText)!);
    doc.execute(edit.dragCopies(page(), ['o7'], 40, 40, newId, measureText)!);
    doc.execute(edit.pasteObjects(page(), edit.copyObjects(page(), ['o7'], noFiles)!, newId, measureText, 'this-lesson')!);
    doc.execute(edit.duplicatePage(doc.lesson, page(), newId));
    const jumps = doc.lesson.pages.flatMap((each) => each.objects).filter((object) => object.jump?.to === 'page');
    // The original, its three copies, and the four of them again on the copy of the page.
    expect(jumps).toHaveLength(8);
    for (const object of jumps) expect(object.jump).toEqual({ to: 'page', page: 'p2' });
  });

  it('is lost by a copy pasted into another lesson, which keeps every other jump and a web link', async () => {
    const { doc, page } = await withJump();
    doc.execute(edit.setLink(page(), byId(page(), 'o12'), 'https://example.com/')!);
    const read = parseClip(serializeClip(edit.copyObjects(page(), ['o7', 'o9', 'o12'], noFiles)!));
    if (!read.ok) throw new Error(read.why);

    // The other lesson has a page with the same id, as any two lessons do: the jump is not to that page.
    const other = new LessonDocument(await allObjectsLessonFile());
    run(other, edit.pasteObjects(other.lesson.pages[1]!, read.clip, (kind) => other.newId(kind), measureText));
    const pasted = other.lesson.pages[1]!.objects.slice(-3);
    expect(pasted.map((object) => [object.jump ?? null, object.link ?? null])).toEqual([
      [null, null],
      [{ to: 'last' }, null],
      [null, 'https://example.com/'],
    ]);
    // The clip is as it was: the copy was made without altering what was copied.
    expect(clipObjects(read.clip)[0]!.jump).toEqual({ to: 'page', page: 'p2' });
  });
});

describe('locking', () => {
  /** Locks these objects on the first page, as their padlocks do. */
  const lock = (doc: LessonDocument, ...ids: string[]): void => doc.execute(edit.setLocked(doc.lesson.pages[0]!, ids, true)!);

  it('locks objects as one step, and an unlocked object carries no field for it', async () => {
    const { doc, page } = await open();
    const before = JSON.stringify(doc.lesson);
    run(doc, edit.setLocked(page(), ['o1', 'o2'], true));
    expect([byId(page(), 'o1').locked, byId(page(), 'o2').locked]).toEqual([true, true]);
    expect(doc.undoLabel).toBe('Lock');

    run(doc, edit.setLocked(page(), ['o1', 'o2'], false));
    expect(byId(page(), 'o1')).not.toHaveProperty('locked');
    expect(byId(page(), 'o2')).not.toHaveProperty('locked');
    expect(doc.undoLabel).toBe('Unlock');
    // A lesson with nothing locked is saved as it was before anything was.
    expect(JSON.stringify(doc.lesson)).toBe(before);
    expect(JSON.stringify(doc.lesson)).not.toContain('"locked"');
  });

  it('locks everything on a page as one step, given every id on it', async () => {
    const { doc, page } = await open();
    lock(doc, 'o2');
    run(doc, edit.setLocked(page(), page().objects.map((object) => object.id), true));
    // All but the class ink, which has no padlock to show it and is never locked.
    expect(page().objects.filter((object) => !object.locked).map((object) => object.id)).toEqual(['k1', 'k2']);
    doc.undo();
    expect(page().objects.filter((object) => object.locked).map((object) => object.id)).toEqual(['o2']);
  });

  it('has nothing to do when every object is already as asked, or none is on the page', async () => {
    const { doc, page } = await open();
    expect(edit.setLocked(page(), ['o1'], false)).toBeNull();
    expect(edit.setLocked(page(), [], true)).toBeNull();
    expect(edit.setLocked(page(), ['o13'], true)).toBeNull();
    lock(doc, 'o1');
    expect(edit.setLocked(page(), ['o1'], true)).toBeNull();
  });

  it('passes over a locked object when objects are moved, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o1');
    run(doc, edit.moveObjects(page(), ['o1', 'o2'], 10, 0, measureText));
    expect(byId<ShapeObject>(page(), 'o1').x).toBe(90);
    expect(byId<TextObject>(page(), 'o2').x).toBe(110);
    expect(edit.moveObjects(page(), ['o1'], 10, 0, measureText)).toBeNull();

    run(doc, edit.moveObjects(page(), ['o1'], 10, 0, measureText, 'ignored'));
    expect(byId<ShapeObject>(page(), 'o1').x).toBe(100);
  });

  it('passes over a locked object when one is resized by a handle, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o1');
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'right', [400, 0], false, measureText)).toBeNull();
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'right', [400, 0], false, measureText, 'ignored'));
    expect(byId<ShapeObject>(page(), 'o1')).toMatchObject({ width: 310, locked: true });
  });

  it('passes over a locked object when objects are deleted, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o7');
    run(doc, edit.deleteObjects(page(), ['o7', 'o2']));
    expect(byId(page(), 'o7')).toBeDefined();
    expect(byId(page(), 'o2')).toBeUndefined();
    expect(edit.deleteObjects(page(), ['o7'])).toBeNull();

    run(doc, edit.deleteObjects(page(), ['o7'], 'ignored'));
    expect(byId(page(), 'o7')).toBeUndefined();
  });

  it('sets no typed number for a locked object, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o1');
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'x', 12, measureText)).toBeNull();
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'width', 200, measureText)).toBeNull();

    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'width', 200, measureText, 'ignored'));
    expect(byId<ShapeObject>(page(), 'o1').width).toBe(200);
  });

  it('lines objects up without a locked one among them, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o7');
    // Without o7, o12 lines up with the right edge of o4 alone, at 510.
    run(doc, edit.alignObjects(page(), ['o4', 'o7', 'o12'], 'right', measureText));
    expect(byId<ShapeObject>(page(), 'o12').x + 60).toBe(510);
    expect(byId<ShapeObject>(page(), 'o7').x).toBe(320);
    doc.undo();

    run(doc, edit.alignObjects(page(), ['o4', 'o7', 'o12'], 'right', measureText, 'ignored'));
    expect(byId<ShapeObject>(page(), 'o7').x + 170).toBe(510);
  });

  it('centres objects without a locked one among them, unless locks are ignored', async () => {
    const { doc, page } = await open();
    const middle = page().size[0] / 2;
    lock(doc, 'o7');
    const { x } = byId<ShapeObject>(page(), 'o7');
    expect(edit.centreOnPage(page(), ['o7'], 'horizontal', measureText)).toBeNull();

    // The block is what is left: o12 alone goes to the middle, and o7 stays.
    run(doc, edit.centreOnPage(page(), ['o7', 'o12'], 'horizontal', measureText));
    expect(byId<ShapeObject>(page(), 'o12').x + 30).toBeCloseTo(middle, 2);
    expect(byId<ShapeObject>(page(), 'o7').x).toBe(x);
    doc.undo();

    run(doc, edit.centreOnPage(page(), ['o7', 'o12'], 'horizontal', measureText, 'ignored'));
    const both = boundsOfAll(measure([byId(page(), 'o7'), byId(page(), 'o12')], page(), measureText));
    expect(both.left + both.width / 2).toBeCloseTo(middle, 2);
    expect(byId<ShapeObject>(page(), 'o7').x).not.toBe(x);
  });

  it('says whether there is anything to centre: something no lock holds, of a kind this build can place', async () => {
    const { doc, page } = await open();
    expect(toBeCentred(page(), [], measureText, 'kept').length > 0).toBe(false);
    expect(toBeCentred(page(), ['o7'], measureText, 'kept').length > 0).toBe(true);
    lock(doc, 'o7');
    expect(toBeCentred(page(), ['o7'], measureText, 'kept').length > 0).toBe(false);
    expect(toBeCentred(page(), ['o7'], measureText, 'ignored').map((each) => each.id)).toEqual(['o7']);
    expect(toBeCentred(page(), ['o7', 'o12'], measureText, 'kept').length > 0).toBe(true);

    // A kind from a newer build is not locked, and is not this build's to place: there is nothing to move.
    run(doc, addObject(page().id, { id: 'o99', type: 'star', layer: 'middle', z: 50, points: 5 } as unknown as LessonObject));
    expect(toBeCentred(page(), ['o99'], measureText, 'kept').length > 0).toBe(false);
    expect(edit.centreOnPage(page(), ['o99'], 'horizontal', measureText)).toBeNull();
    expect(toBeCentred(page(), ['o99', 'o12'], measureText, 'kept').length > 0).toBe(true);
  });

  it('spaces objects out without a locked one among them, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o5');
    // That leaves two, which is too few to space out.
    expect(edit.distributeObjects(page(), ['o1', 'o5', 'o9'], 'vertical', measureText)).toBeNull();
    run(doc, edit.distributeObjects(page(), ['o1', 'o5', 'o9'], 'vertical', measureText, 'ignored'));
    expect(byId<ShapeObject>(page(), 'o5').y).not.toBe(320);
  });

  it('leaves a locked object in its layer and its place there, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o8', 'o2');
    expect(edit.sendToLayer(page(), ['o8'], 'base')).toBeNull();
    expect(edit.shiftObjects(page(), ['o2'], 'front')).toBeNull();

    run(doc, edit.sendToLayer(page(), ['o8'], 'base', 'ignored'));
    expect(byId(page(), 'o8').layer).toBe('base');
    run(doc, edit.shiftObjects(page(), ['o2'], 'front', 'ignored'));
    expect(byId(page(), 'o2').z).toBe(6);
  });

  it('leaves a locked object in its layer when rows are dropped in another, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o2');
    expect(edit.restackObjects(page(), ['o2'], 'upper', 1)).toBeNull();

    // Dropped along with one that is not locked, only that one goes, to the place asked for.
    run(doc, edit.restackObjects(page(), ['o2', 'o8'], 'upper', 1));
    expect(byId(page(), 'o2').layer).toBe('middle');
    const upper = page().objects.filter((object) => object.layer === 'upper').sort((a, b) => b.z - a.z);
    expect(upper.map((object) => object.id)).toEqual(['o12', 'o8', 'o11', 'o10']);

    run(doc, edit.restackObjects(page(), ['o2'], 'upper', 0, 'ignored'));
    expect(byId(page(), 'o2').layer).toBe('upper');
  });

  it('leaves locked ink when the eraser passes over it, unless locks are ignored', async () => {
    const { doc, page } = await open();
    lock(doc, 'o11');
    const nothing: Rubbed = new Map();
    expect(edit.rubbedBy(page(), nothing, [150, 120], [150, 150], 4, true)).toBe(nothing);
    expect([...edit.rubbedBy(page(), nothing, [150, 120], [150, 150], 4, true, 'ignored').keys()]).toEqual(['o11']);

    // Told that nothing is left of either, it still takes only the one that is not locked.
    const gone: Rubbed = new Map([['o11', []], ['k1', []]]);
    const newId = (): string => doc.newId('o');
    run(doc, edit.rubOut(page(), gone, newId));
    expect(byId(page(), 'o11')).toBeDefined();
    expect(byId(page(), 'k1')).toBeUndefined();
    run(doc, edit.rubOut(page(), gone, newId, 'ignored'));
    expect(byId(page(), 'o11')).toBeUndefined();
  });

  it('still restyles a locked object, hides it at the start and gives it a tap action', async () => {
    const { doc, page } = await open();
    lock(doc, 'o5', 'o2');
    run(doc, edit.restyleShapes(page(), ['o5'], { fill: null }));
    run(doc, edit.labelShapes(page(), ['o5'], 'Show'));
    run(doc, edit.restyleText(page(), ['o2'], { italic: true }, measureText));
    run(doc, edit.setStartsHidden(page(), 'o5', true));
    run(doc, edit.setTapTarget(page(), byId(page(), 'o5'), 'o2', true));
    expect(byId(page(), 'o5')).toMatchObject({ fill: null, label: 'Show', hidden: true, locked: true, onTap: { toggle: ['o6', 'o2'] } });
  });
});

describe('one stroke of class ink', () => {
  it('is never locked, hidden at the start or made something a button shows', async () => {
    const { doc, page } = await open();
    expect(edit.setLocked(page(), ['k1'], true)).toBeNull();
    expect(edit.setStartsHidden(page(), 'k1', true)).toBeNull();
    expect(edit.setTapTarget(page(), byId(page(), 'o5'), 'k1', true)).toBeNull();

    // Named along with something else, it is passed over.
    run(doc, edit.setLocked(page(), ['k1', 'o1'], true));
    expect(byId(page(), 'o1').locked).toBe(true);
    expect(byId(page(), 'k1')).not.toHaveProperty('locked');
  });

  it('is still rubbed out, cleared, reset and kept', async () => {
    const { doc, page } = await open();
    run(doc, edit.rubOut(page(), new Map([['k1', []]]), () => doc.newId('k')));
    run(doc, edit.restackObjects(page(), ['k2'], 'upper', 0));
    expect(byId(page(), 'k1')).toBeUndefined();
    expect(byId(page(), 'k2').layer).toBe('upper');
    // Once kept it is permanent ink, an object like any other.
    run(doc, edit.setLocked(page(), ['k2'], true));
    run(doc, edit.setStartsHidden(page(), 'k2', true));
    expect(byId(page(), 'k2')).toMatchObject({ locked: true, hidden: true });
  });
});

describe('moving in class', () => {
  /** Moves objects on the first page in class, as dragging them while teaching does. */
  const moveInClass = (doc: LessonDocument, ids: string[], dx: number, dy: number): void =>
    doc.execute(edit.moveInClass(doc.lesson.pages[0]!, ids, dx, dy, measureText)!);

  it('adds up how far an object has been moved, to a hundredth of a point, and leaves its own place alone', async () => {
    const { doc, page } = await open();
    run(doc, edit.moveInClass(page(), ['o5', 'o2'], 10.004, -5.006, measureText));
    expect(byId(page(), 'o5').movedInClass).toEqual([10, -5.01]);
    expect(byId(page(), 'o2').movedInClass).toEqual([10, -5.01]);
    expect(doc.undoLabel).toBe('Move');

    moveInClass(doc, ['o5'], 0.333, 20);
    expect(byId(page(), 'o5').movedInClass).toEqual([10.33, 14.99]);
    // Where it was prepared is where it still is in the file.
    expect(byId<ShapeObject>(page(), 'o5')).toMatchObject({ x: 100, y: 320 });
    expect(byId<TextObject>(page(), 'o2')).toMatchObject({ x: 100, y: 122 });
  });

  it('takes the field away when an object is moved back to exactly where it started', async () => {
    const { doc, page } = await open();
    const before = JSON.stringify(doc.lesson);
    moveInClass(doc, ['o5'], 10, -5);
    run(doc, edit.moveInClass(page(), ['o5'], -10, 5, measureText));
    expect(byId(page(), 'o5')).not.toHaveProperty('movedInClass');
    // A lesson with nothing moved in class is saved as it was before anything was.
    expect(JSON.stringify(doc.lesson)).toBe(before);
  });

  it('passes over a locked object, whether or not locks are being ignored in Prep', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o5'], true)!);
    run(doc, edit.moveInClass(page(), ['o5', 'o7'], 10, 0, measureText));
    expect(byId(page(), 'o5')).not.toHaveProperty('movedInClass');
    expect(byId(page(), 'o7').movedInClass).toEqual([10, 0]);
    expect(edit.moveInClass(page(), ['o5'], 10, 0, measureText)).toBeNull();
  });

  it('passes over ink of either kind, which a drag while teaching does not pick up', async () => {
    const { doc, page } = await open();
    expect(edit.moveInClass(page(), ['o10'], 10, 0, measureText)).toBeNull();
    expect(edit.moveInClass(page(), ['k1'], 10, 0, measureText)).toBeNull();

    const ink = JSON.stringify([byId(page(), 'o10'), byId(page(), 'k1')]);
    run(doc, edit.moveInClass(page(), ['o10', 'k1', 'o5'], 10, 0, measureText));
    expect(byId(page(), 'o5').movedInClass).toEqual([10, 0]);
    expect(JSON.stringify([byId(page(), 'o10'), byId(page(), 'k1')])).toBe(ink);
  });

  it('has nothing to move when none of the objects is on the page, or there is no amount', async () => {
    const { page } = await open();
    expect(edit.moveInClass(page(), ['o13'], 5, 5, measureText)).toBeNull();
    expect(edit.moveInClass(page(), [], 5, 5, measureText)).toBeNull();
    expect(edit.moveInClass(page(), ['o5'], 0, 0, measureText)).toBeNull();
  });

  it('keeps the middle of each object thirty points in from the page’s edge, on every side, counted from where it is drawn while teaching', async () => {
    const { doc, page } = await open();
    // o12 is 60 across and 60 down, prepared at (430, 610) on a page 612 by 792, so its middle is at (460, 640). It is drawn while teaching 100 to the right of that.
    moveInClass(doc, ['o12'], 100, 0);
    run(doc, edit.moveInClass(page(), ['o12'], 200, 0, measureText));
    expect(byId(page(), 'o12').movedInClass).toEqual([122, 0]);
    // Already as far as it can go.
    expect(edit.moveInClass(page(), ['o12'], 50, 0, measureText)).toBeNull();
    // To the left it goes as far: its middle is thirty points in from that edge.
    moveInClass(doc, ['o12'], -1000, 0);
    expect(byId(page(), 'o12').movedInClass).toEqual([-430, 0]);
    // And the same up and down.
    moveInClass(doc, ['o12'], 0, -1000);
    expect(byId(page(), 'o12').movedInClass).toEqual([-430, -610]);
    moveInClass(doc, ['o12'], 0, 5000);
    expect(byId(page(), 'o12').movedInClass).toEqual([-430, 122]);
  });

  it('leaves an object saved further off the page than that where it is, takes it no further, and lets it come back', async () => {
    const { doc, page } = await open();
    // As a lesson saved before this rule could have it: only ten points of o12 on the page at the right, and its middle off it.
    doc.execute(updateObject('p1', 'o12', { movedInClass: [172, 0] }));
    expect(edit.moveInClass(page(), ['o12'], 5, 0, measureText)).toBeNull();
    moveInClass(doc, ['o12'], 0, 10);
    expect(byId(page(), 'o12').movedInClass).toEqual([172, 10]);
    moveInClass(doc, ['o12'], -100, 0);
    expect(byId(page(), 'o12').movedInClass).toEqual([72, 10]);
  });
});

describe('resetting a page', () => {
  it('takes every object back to where it was prepared and empties the class layer, as one step', async () => {
    const { doc, page } = await open();
    doc.execute(edit.moveInClass(page(), ['o5'], 10, 20, measureText)!);
    doc.execute(edit.moveInClass(page(), ['o7'], -30, 5, measureText)!);
    // A locked object can have been moved before it was locked. It goes back too.
    doc.execute(edit.setLocked(page(), ['o7'], true)!);
    run(doc, edit.resetPage(page()));
    expect(page().objects.some((object) => 'movedInClass' in object)).toBe(false);
    expect(page().objects.filter((object) => object.layer === 'class')).toEqual([]);
    expect(page().objects).toHaveLength(12);
    expect(doc.undoLabel).toBe('Reset Page');

    // One undo puts back the moves, the ink and the shape drawn in class.
    doc.undo();
    expect(byId(page(), 'o5').movedInClass).toEqual([10, 20]);
    expect(byId(page(), 'o7').movedInClass).toEqual([-30, 5]);
    expect(page().objects.filter((object) => object.layer === 'class').map((object) => object.id)).toEqual(['k1', 'k2', 'o19']);
  });

  it('empties the class layer of whatever is on it, even a shape locked while preparing', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o19'], true)!);
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o19')).toBeUndefined();
  });

  it('leaves alone what was kept from the class layer', async () => {
    const { doc, page } = await open();
    doc.execute(edit.restackObjects(page(), ['o19', 'k1'], 'middle', 0)!);
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o19')).toMatchObject({ layer: 'middle', x: 450, y: 650 });
    expect(byId(page(), 'k1')).toMatchObject({ layer: 'middle' });
    expect(byId(page(), 'k2')).toBeUndefined();
  });

  it('takes a button’s link to what was drawn in class with it, and undo puts the link back', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setTapTarget(page(), byId(page(), 'o5'), 'o19', true)!);
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });
  });

  it('is one step called Reset Page even with only ink to clear, or only moves to put back', async () => {
    const { doc, page, second } = await open();
    run(doc, edit.resetPage(page()));
    expect(doc.undoLabel).toBe('Reset Page');

    doc.execute(edit.moveInClass(second(), ['o14'], 10, 20, measureText)!);
    run(doc, edit.resetPage(second()));
    expect(doc.undoLabel).toBe('Reset Page');
  });

  it('has nothing to do on a page with nothing on the class layer and nothing moved', async () => {
    const { second } = await open();
    expect(edit.resetPage(second())).toBeNull();
  });

  it('is not what wiping the class ink does: that leaves moved objects where they are', async () => {
    const { doc, page } = await open();
    doc.execute(edit.moveInClass(page(), ['o5'], 10, 20, measureText)!);
    run(doc, edit.wipeClassInk(page()));
    expect(byId(page(), 'o5').movedInClass).toEqual([10, 20]);
  });
});

describe('resetting a lesson', () => {
  it('does to every page what resetting a page does to one, as one step called Reset Lesson', async () => {
    const { doc, page, second } = await open();
    doc.execute(edit.moveInClass(page(), ['o5'], 10, 20, measureText)!);
    doc.execute(edit.moveInClass(second(), ['o14'], -30, 5, measureText)!);
    doc.execute(edit.drawStroke(second(), 'k9', 'class', { color: '#c0392b', width: 3 }, [[10, 10, 0.5], [40, 40, 0.5]])!);
    // What was kept from the class layer is left alone, as Reset Page leaves it.
    doc.execute(edit.restackObjects(page(), ['k1'], 'middle', 0)!);
    const before = JSON.stringify(doc.lesson);

    // What the lesson comes to with each page reset by itself.
    run(doc, edit.resetPage(page()));
    run(doc, edit.resetPage(second()));
    const apart = JSON.stringify(doc.lesson);
    doc.undo();
    doc.undo();
    expect(JSON.stringify(doc.lesson)).toBe(before);

    run(doc, edit.resetLesson(doc.lesson));
    expect(doc.undoLabel).toBe('Reset Lesson');
    expect(JSON.stringify(doc.lesson)).toBe(apart);
    for (const each of doc.lesson.pages) {
      expect(each.objects.some((object) => 'movedInClass' in object)).toBe(false);
      expect(each.objects.filter((object) => object.layer === 'class')).toEqual([]);
    }
    expect(byId(page(), 'k1')).toMatchObject({ layer: 'middle' });

    // One undo puts everything back, on every page.
    doc.undo();
    expect(JSON.stringify(doc.lesson)).toBe(before);
  });

  it('is one step called Reset Lesson even when only one page has anything to put back', async () => {
    const { doc, second } = await open();
    expect(edit.resetPage(second())).toBeNull();
    run(doc, edit.resetLesson(doc.lesson));
    expect(doc.undoLabel).toBe('Reset Lesson');
  });

  it('has nothing to do in a lesson with nothing on any class layer and nothing moved', async () => {
    const { doc } = await open();
    run(doc, edit.resetLesson(doc.lesson));
    expect(edit.resetLesson(doc.lesson)).toBeNull();
  });
});

describe('what is hidden while teaching', () => {
  it('is whatever starts hidden, until a tap says otherwise', async () => {
    const { page } = await open();
    expect([...hiddenOn(page(), new Map())]).toEqual(['o6']);
    expect([...hiddenOn(page(), new Map([['o6', true]]))]).toEqual([]);
    expect([...hiddenOn(page(), new Map([['o7', false]]))].sort()).toEqual(['o6', 'o7']);
  });
});

describe('copying objects', () => {
  it('holds the objects asked for, as they are, in the order they sit on the page', async () => {
    const { page } = await open();
    const clip = edit.copyObjects(page(), ['o6', 'o5'], noFiles);
    expect(clipObjects(clip!)).toEqual([byId(page(), 'o5'), byId(page(), 'o6')]);
    expect(clipObjects(clip!)[0]).toBe(byId(page(), 'o5'));
    // It is what goes on the clipboard, and comes back from there as it went.
    expect(parseClip(serializeClip(clip!))).toEqual({ ok: true, clip });
  });

  it('copies a locked object, which copying leaves where it is', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o5'], true)!);
    expect(clipObjects(edit.copyObjects(page(), ['o5'], noFiles)!)).toEqual([byId(page(), 'o5')]);
  });

  it('leaves out class ink and a kind of object from a newer version, and has nothing to copy without the rest', async () => {
    const { doc, page } = await open();
    doc.execute(addObject('p1', { id: 'o30', type: 'sticker', layer: 'middle', z: 9 }));
    expect(clipObjects(edit.copyObjects(page(), ['k1', 'o30', 'o7', 'k2'], noFiles)!).map((object) => object.id)).toEqual(['o7']);
    expect(edit.copyObjects(page(), ['k1', 'o30'], noFiles)).toBeNull();
    expect(edit.copyObjects(page(), ['o99'], noFiles)).toBeNull();
    expect(edit.copyObjects(page(), [], noFiles)).toBeNull();
  });
});

describe('pasting objects', () => {
  /** What copying these objects on a page puts on the clipboard, read back from its text as another window would read it. */
  function copied(page: Page, ...ids: string[]): Clip {
    const read = parseClip(serializeClip(edit.copyObjects(page, ids, noFiles)!));
    if (!read.ok) throw new Error(`The clip did not come back: ${read.why}.`);
    return read.clip;
  }

  /** Pastes a clip on a page, as one step that is checked to undo and redo. */
  const paste = (doc: LessonDocument, page: Page, clip: Clip): void =>
    run(doc, edit.pasteObjects(page, clip, () => doc.newId('o'), measureText));

  it('gives a pasted button the pasted answer to show, and leaves the original with its own', async () => {
    const { doc, page } = await open();
    paste(doc, page(), copied(page(), 'o5', 'o6'));

    // The lesson's ids ran to o19, so the copies are o20 and o21.
    expect(byId(page(), 'o20').onTap).toEqual({ toggle: ['o21'] });
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });
    // While teaching, both answers start hidden, and each button shows its own.
    expect([...hiddenOn(page(), new Map())]).toEqual(['o6', 'o21']);
    expect(doc.undoLabel).toBe('Paste');
  });

  it('gives every copy a new id, and puts the copies on top of their layers in the order they were in', async () => {
    const { doc, page, second } = await open();
    const before = second().objects;
    // From the bottom up on the first page: o1 on Base, o2 then o5 on Middle, o10 on Upper.
    paste(doc, second(), copied(page(), 'o10', 'o5', 'o1', 'o2'));

    const added = second().objects.slice(before.length);
    expect(second().objects.slice(0, before.length)).toEqual(before);
    expect(added.map((object) => [object.id, object.layer, object.z])).toEqual([
      ['o20', 'base', 1],
      ['o21', 'middle', 4],
      ['o22', 'middle', 5],
      ['o23', 'upper', 1],
    ]);
    expect(added.map((object) => object.type)).toEqual(['shape', 'text', 'shape', 'ink']);
    // The originals are where they were, as they were.
    expect(page().objects.map((object) => object.id)).not.toContain('o20');
  });

  it('is one step however many objects it adds, and one for a single object too', async () => {
    const { doc, page, second } = await open();
    paste(doc, second(), copied(page(), 'o1', 'o2', 'o3'));
    expect(doc.undo()).toBe(true);
    expect(second().objects).toHaveLength(6);
    expect(doc.redoLabel).toBe('Paste');

    paste(doc, second(), copied(page(), 'o1'));
    expect(doc.undoLabel).toBe('Paste');
  });

  it('lands in the same place on another page, and ten points down and to the right on the page it came from', async () => {
    const { doc, page, second } = await open();
    const clip = copied(page(), 'o7', 'o8');

    paste(doc, second(), clip);
    expect(byId<ShapeObject>(second(), 'o20')).toMatchObject({ x: 320, y: 400, width: 170, height: 90 });
    expect(byId<ShapeObject>(second(), 'o21')).toMatchObject({ x: 290, y: 520, width: -190, height: -110 });

    paste(doc, page(), clip);
    expect(byId<ShapeObject>(page(), 'o22')).toMatchObject({ x: 330, y: 410, width: 170, height: 90 });
    expect(byId<ShapeObject>(page(), 'o23')).toMatchObject({ x: 300, y: 530, width: -190, height: -110 });
    // Apart from where it is, which one it is and its place in the stack, a copy is its original.
    const { id: _id, x: _x, y: _y, z: _z, ...rest } = byId<ShapeObject>(page(), 'o22');
    const { id: _id7, x: _x7, y: _y7, z: _z7, ...original } = byId<ShapeObject>(page(), 'o7');
    expect(rest).toEqual(original);
  });

  it('lands a further ten points on for each time it is pasted again', async () => {
    const { doc, page, second } = await open();
    const clip = copied(page(), 'o7');

    paste(doc, page(), clip);
    paste(doc, page(), clip);
    paste(doc, page(), clip);
    expect(['o20', 'o21', 'o22'].map((id) => [byId<ShapeObject>(page(), id).x, byId<ShapeObject>(page(), id).y])).toEqual([
      [330, 410],
      [340, 420],
      [350, 430],
    ]);

    // On another page the first is in the same place, and the next beside it.
    paste(doc, second(), clip);
    paste(doc, second(), clip);
    expect(['o23', 'o24'].map((id) => [byId<ShapeObject>(second(), id).x, byId<ShapeObject>(second(), id).y])).toEqual([
      [320, 400],
      [330, 410],
    ]);
  });

  it('moves pasted ink as it moves anything else, point by point', async () => {
    const { doc, second } = await open();
    const stroke = byId<InkObject>(second(), 'o18');
    paste(doc, second(), copied(second(), 'o18'));
    const moved = (value: number): number => Math.round((value + 10) * 100) / 100;
    expect(byId<InkObject>(second(), 'o20').points).toEqual(stroke.points.map(([x, y, pressure]) => [moved(x), moved(y), pressure]));
  });

  it('keeps whether a copy starts hidden, and not that it was locked or how far it was moved in class', async () => {
    const { doc, page, second } = await open();
    doc.execute(edit.moveInClass(page(), ['o6'], 30, 40, measureText)!);
    doc.execute(edit.setLocked(page(), ['o6'], true)!);
    expect(byId(page(), 'o6')).toMatchObject({ hidden: true, locked: true, movedInClass: [30, 40] });

    paste(doc, second(), copied(page(), 'o6'));
    const copy = byId<TextObject>(second(), 'o20');
    expect(copy.hidden).toBe(true);
    expect(copy).not.toHaveProperty('locked');
    expect(copy).not.toHaveProperty('movedInClass');
    // It is where the original was prepared, not where it was dragged to in class.
    expect(copy).toMatchObject({ x: 230, y: 326 });
    // The original is still locked and still moved.
    expect(byId(page(), 'o6')).toMatchObject({ locked: true, movedInClass: [30, 40] });
  });

  it('puts a copy of what was drawn in class on Middle, since nothing is put on the class layer while preparing', async () => {
    const { doc, page, second } = await open();
    paste(doc, second(), copied(page(), 'o19'));
    expect(byId(second(), 'o20')).toMatchObject({ type: 'shape', layer: 'middle', z: 4, x: 450, y: 650 });
    expect(second().objects.some((object) => object.layer === 'class')).toBe(false);
  });

  it('leaves out a link to anything that was not copied with it', async () => {
    const { doc, page, second } = await open();
    // o9 shows o7 and o8. Only o7 comes with it.
    paste(doc, second(), copied(page(), 'o9', 'o7'));
    expect(byId(second(), 'o21').onTap).toEqual({ toggle: ['o20'] });

    paste(doc, second(), copied(page(), 'o5'));
    expect(byId(second(), 'o22')).not.toHaveProperty('onTap');
  });

  it('passes over class ink and a kind of object from a newer version, whatever a clip holds', async () => {
    const { doc, page, second } = await open();
    const sticker: LessonObject = { id: 'o30', type: 'sticker', layer: 'middle', z: 9 };
    const button: LessonObject = { ...byId(page(), 'o9'), onTap: { toggle: ['o30', 'k1', 'o7'] } };
    // No copy in the app makes a clip like this one. Another build, or anything else, could.
    const clip = clipOf(page(), [byId(page(), 'k1'), sticker, byId(page(), 'o7'), button], noFiles);

    paste(doc, second(), clip);
    const added = second().objects.slice(6);
    expect(added.map((object) => [object.id, object.type])).toEqual([
      ['o20', 'shape'],
      ['o21', 'shape'],
    ]);
    expect(byId(second(), 'o21').onTap).toEqual({ toggle: ['o20'] });

    expect(edit.pasteObjects(second(), clipOf(page(), [byId(page(), 'k1'), sticker], noFiles), () => doc.newId('o'), measureText)).toBeNull();
    expect(edit.pasteObjects(second(), clipOf(page(), [], noFiles), () => doc.newId('o'), measureText)).toBeNull();
  });

  it('lands a copy where its original was on a smaller page, though that is off the page, where it can still be found', async () => {
    const { doc, page, second } = await open();
    // The first page is 792 points tall and the second 612: both of these are below its bottom edge, and within reach of it.
    paste(doc, second(), copied(page(), 'o12', 'o10'));
    expect(byId<ShapeObject>(second(), 'o21')).toMatchObject({ x: 430, y: 610 });
    expect(byId<InkObject>(second(), 'o20').points).toEqual(byId<InkObject>(page(), 'o10').points);
  });

  it('measures a text box that hugs its words where it lands, as the page’s right edge wraps it', async () => {
    const { doc, page, second } = await open();
    doc.execute(edit.moveObjects(second(), ['o14'], 400, 0, measureText)!);
    // 22 letters of 18 points each measure 396 across. At x 480 on a page 792 wide there is room for 312.
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 480, width: 312 });

    // On the first page, 612 wide, there is room for 132.
    paste(doc, page(), copied(second(), 'o14'));
    expect(byId<TextObject>(page(), 'o20')).toMatchObject({ x: 480, y: 90, autoWidth: true, width: hugWidth(132) });
    // A box that wraps at a width of its own keeps it.
    paste(doc, page(), copied(second(), 'o17'));
    expect(byId<TextObject>(page(), 'o21')).toMatchObject({ x: 400, y: 290, width: 300 });
  });

  it('adds each copy with its fields in the order its original has them, so that it is saved as the same text', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o5'], true)!);
    paste(doc, page(), copied(page(), 'o5', 'o6'));
    expect(Object.keys(byId(page(), 'o20'))).toEqual(Object.keys(byId(page(), 'o5')).filter((key) => key !== 'locked'));
    expect(Object.keys(byId(page(), 'o21'))).toEqual(Object.keys(byId(page(), 'o6')));
  });
});

describe('duplicating objects', () => {
  it('adds copies ten points down and to the right, on top, as one step, with the links among them kept', async () => {
    const { doc, page } = await open();
    run(doc, edit.duplicateObjects(page(), ['o6', 'o5'], () => doc.newId('o'), measureText));
    expect(doc.undoLabel).toBe('Duplicate');
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: 110, y: 330, layer: 'middle', z: 8, onTap: { toggle: ['o21'] } });
    expect(byId<TextObject>(page(), 'o21')).toMatchObject({ x: 240, y: 336, layer: 'middle', z: 9, hidden: true });
    expect(byId(page(), 'o5').onTap).toEqual({ toggle: ['o6'] });
  });

  it('steps on again from a copy when that is duplicated in its turn', async () => {
    const { doc, page } = await open();
    run(doc, edit.duplicateObjects(page(), ['o7'], () => doc.newId('o'), measureText));
    run(doc, edit.duplicateObjects(page(), ['o20'], () => doc.newId('o'), measureText));
    expect(byId<ShapeObject>(page(), 'o21')).toMatchObject({ x: 340, y: 420 });
  });

  it('makes of a locked object a copy that is not locked, and of one moved in class a copy that is not', async () => {
    const { doc, page } = await open();
    doc.execute(edit.moveInClass(page(), ['o7'], 5, 5, measureText)!);
    doc.execute(edit.setLocked(page(), ['o7'], true)!);
    run(doc, edit.duplicateObjects(page(), ['o7'], () => doc.newId('o'), measureText));
    expect(byId(page(), 'o20')).not.toHaveProperty('locked');
    expect(byId(page(), 'o20')).not.toHaveProperty('movedInClass');
    expect(byId(page(), 'o20')).toMatchObject({ x: 330, y: 410 });
  });

  it('has nothing to do for class ink, a kind from a newer version, or what is not on the page, and takes no id', async () => {
    const { doc, page } = await open();
    doc.execute(addObject('p1', { id: 'o30', type: 'sticker', layer: 'middle', z: 9 }));
    expect(edit.duplicateObjects(page(), ['k1', 'o30', 'o99'], () => doc.newId('o'), measureText)).toBeNull();
    expect(edit.duplicateObjects(page(), [], () => doc.newId('o'), measureText)).toBeNull();
    expect(doc.newId('o')).toBe('o31');
  });
});

describe('cutting objects', () => {
  it('holds what it removes, as one step that undo puts back', async () => {
    const { doc, page } = await open();
    const [button, answer] = [byId(page(), 'o5'), byId(page(), 'o6')];
    const cut = edit.cutObjects(page(), ['o6', 'o5'], noFiles);
    expect(clipObjects(cut!.clip)).toEqual([button, answer]);

    run(doc, cut!.command);
    expect(doc.undoLabel).toBe('Cut');
    expect(page().objects.map((object) => object.id)).not.toContain('o5');
    expect(page().objects.map((object) => object.id)).not.toContain('o6');
  });

  it('pastes back in the very place it was cut from, on the same page', async () => {
    const { doc, page } = await open();
    const cut = edit.cutObjects(page(), ['o7'], noFiles)!;
    doc.execute(cut.command);
    run(doc, edit.pasteObjects(page(), cut.clip, () => doc.newId('o'), measureText));
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: 320, y: 400 });
  });

  it('passes over a locked object, which it neither removes nor holds, unless locks are ignored', async () => {
    const { doc, page } = await open();
    doc.execute(edit.setLocked(page(), ['o5', 'o7'], true)!);

    const cut = edit.cutObjects(page(), ['o5', 'o6', 'o7'], noFiles);
    expect(clipObjects(cut!.clip).map((object) => object.id)).toEqual(['o6']);
    run(doc, cut!.command);
    expect(page().objects.map((object) => object.id)).toEqual(expect.arrayContaining(['o5', 'o7']));
    expect(page().objects.map((object) => object.id)).not.toContain('o6');

    expect(edit.cutObjects(page(), ['o5', 'o7'], noFiles)).toBeNull();
    const ignoring = edit.cutObjects(page(), ['o5', 'o7'], noFiles, 'ignored');
    expect(clipObjects(ignoring!.clip).map((object) => object.id)).toEqual(['o5', 'o7']);
    run(doc, ignoring!.command);
    expect(page().objects.map((object) => object.id)).not.toContain('o5');
  });

  it('removes nothing it cannot hold: class ink and a kind from a newer version stay on the page', async () => {
    const { doc, page } = await open();
    doc.execute(addObject('p1', { id: 'o30', type: 'sticker', layer: 'middle', z: 9 }));

    const cut = edit.cutObjects(page(), ['k1', 'o30', 'o7'], noFiles);
    expect(clipObjects(cut!.clip).map((object) => object.id)).toEqual(['o7']);
    run(doc, cut!.command);
    expect(page().objects.map((object) => object.id)).toEqual(expect.arrayContaining(['k1', 'o30']));

    expect(edit.cutObjects(page(), ['k1', 'o30'], noFiles)).toBeNull();
    expect(edit.cutObjects(page(), ['o99'], noFiles)).toBeNull();
  });

  it('takes what it removes off any button that showed it, as deleting does', async () => {
    const { doc, page } = await open();
    run(doc, edit.cutObjects(page(), ['o7'], noFiles)!.command);
    expect(byId(page(), 'o9').onTap).toEqual({ toggle: ['o8'] });
  });
});

describe('dragging copies', () => {
  const newIds = (doc: LessonDocument) => () => doc.newId('o');

  it('adds a copy of each where it was dragged to and leaves the originals, on top, as one step, with the links among them kept', async () => {
    const { doc, page } = await open();
    const before = [byId(page(), 'o5'), byId(page(), 'o6')];
    run(doc, edit.dragCopies(page(), ['o6', 'o5'], 40, -25.5, newIds(doc), measureText));
    expect(doc.undoLabel).toBe('Duplicate');
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: 140, y: 294.5, layer: 'middle', z: 8, onTap: { toggle: ['o21'] } });
    expect(byId<TextObject>(page(), 'o21')).toMatchObject({ x: 270, y: 300.5, layer: 'middle', z: 9, hidden: true });
    // The very objects that were there, untouched.
    expect([byId(page(), 'o5'), byId(page(), 'o6')]).toEqual(before);
    expect(byId(page(), 'o5')).toBe(before[0]);
  });

  it('leaves each copy as a duplicate that was then moved there would be, but for being one step', async () => {
    const dragged = await open();
    run(dragged.doc, edit.dragCopies(dragged.page(), ['o5', 'o6', 'o7'], 63.337, 41.2, newIds(dragged.doc), measureText));

    const moved = await open();
    moved.doc.execute(edit.duplicateObjects(moved.page(), ['o5', 'o6', 'o7'], newIds(moved.doc), measureText)!);
    moved.doc.execute(edit.moveObjects(moved.page(), ['o20', 'o21', 'o22'], 63.337 - 10, 41.2 - 10, measureText)!);
    expect(JSON.stringify(dragged.doc.lesson)).toBe(JSON.stringify(moved.doc.lesson));
  });

  it('lands a copy where it is dropped, even exactly on another object of its kind', async () => {
    const { doc, page } = await open();
    const [x, y] = [byId<ShapeObject>(page(), 'o7').x - byId<ShapeObject>(page(), 'o5').x, byId<ShapeObject>(page(), 'o7').y - byId<ShapeObject>(page(), 'o5').y];
    run(doc, edit.dragCopies(page(), ['o5'], x, y, newIds(doc), measureText));
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: byId<ShapeObject>(page(), 'o7').x, y: byId<ShapeObject>(page(), 'o7').y });
  });

  it('is cut short at the page’s edge exactly as a move of the same objects is', async () => {
    for (const [dx, dy] of [[9000, 9000], [-9000, -9000], [9000, -3]] as const) {
      const dragged = await open();
      run(dragged.doc, edit.dragCopies(dragged.page(), ['o5', 'o7'], dx, dy, newIds(dragged.doc), measureText));
      const moved = await open();
      moved.doc.execute(edit.moveObjects(moved.page(), ['o5', 'o7'], dx, dy, measureText)!);
      for (const [copy, original] of [['o20', 'o5'], ['o21', 'o7']] as const) {
        const { x, y } = byId<ShapeObject>(moved.page(), original);
        expect(byId<ShapeObject>(dragged.page(), copy), `${original} by ${dx}, ${dy}`).toMatchObject({ x, y });
      }
    }
  });

  it('has nothing to do for no distance at all, or a drag the page’s edge cuts down to none, and takes no id', async () => {
    const { doc, page } = await open();
    expect(edit.dragCopies(page(), ['o5'], 0, 0, newIds(doc), measureText)).toBeNull();
    doc.execute(edit.moveObjects(page(), ['o5'], -9000, 0, measureText)!);
    expect(edit.dragCopies(page(), ['o5'], -30, 0, newIds(doc), measureText)).toBeNull();
    expect(doc.newId('o')).toBe('o20');
  });

  it('copies a locked object too, as duplicating does, and the copy is not locked or moved in class', async () => {
    const { doc, page } = await open();
    doc.execute(edit.moveInClass(page(), ['o7'], 5, 5, measureText)!);
    doc.execute(edit.setLocked(page(), ['o7'], true)!);
    run(doc, edit.dragCopies(page(), ['o7', 'o5'], 30, 30, newIds(doc), measureText));
    expect(byId(page(), 'o21')).not.toHaveProperty('locked');
    expect(byId(page(), 'o21')).not.toHaveProperty('movedInClass');
    expect(byId(page(), 'o21')).toMatchObject({ x: 350, y: 430 });
    expect(byId(page(), 'o7')).toMatchObject({ x: 320, y: 400, locked: true, movedInClass: [5, 5] });
  });

  it('measures a text box that hugs its words where its copy lands, as the page’s right edge wraps it', async () => {
    const { doc, second } = await open();
    // 22 letters of 18 points each measure 396 across. At x 480 on a page 792 wide there is room for 312.
    run(doc, edit.dragCopies(second(), ['o14'], 400, 0, newIds(doc), measureText));
    expect(byId<TextObject>(second(), 'o20')).toMatchObject({ x: 480, width: 312 });
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 80, width: 400 });
  });

  it('has nothing to do for class ink, a kind from a newer version, or what is not on the page, and takes no id', async () => {
    const { doc, page } = await open();
    doc.execute(addObject('p1', { id: 'o30', type: 'sticker', layer: 'middle', z: 9 }));
    expect(edit.dragCopies(page(), ['k1', 'o30', 'o99'], 20, 20, newIds(doc), measureText)).toBeNull();
    expect(edit.dragCopies(page(), [], 20, 20, newIds(doc), measureText)).toBeNull();
    expect(doc.newId('o')).toBe('o31');
  });
});

describe('placing objects at a point', () => {
  /** What copying these objects on a page puts on the clipboard. */
  const copied = (page: Page, ...ids: string[]): Clip => edit.copyObjects(page, ids, noFiles)!;

  /** Places a clip on a page with its corner at a point, as one step that is checked to undo and redo. */
  const place = (doc: LessonDocument, page: Page, clip: Clip, at: [number, number]): void =>
    run(doc, edit.placeObjects(page, clip, at, (kind) => doc.newId(kind), measureText));

  it('puts the top-left corner of them all at the point, as one step, with their places among themselves and their links kept', async () => {
    const { doc, page, second } = await open();
    // The button is at 100, 320 and its answer at 230, 326: the corner of the two is the button's.
    place(doc, second(), copied(page(), 'o6', 'o5'), [300, 400]);
    expect(doc.undoLabel).toBe('Paste');
    expect(byId<ShapeObject>(second(), 'o20')).toMatchObject({ x: 300, y: 400, layer: 'middle', z: 4, onTap: { toggle: ['o21'] } });
    expect(byId<TextObject>(second(), 'o21')).toMatchObject({ x: 430, y: 406, layer: 'middle', z: 5, hidden: true });
    doc.undo();
    expect(doc.canUndo).toBe(false);
  });

  it('lands where it is put, even exactly on another object of its kind', async () => {
    const { doc, page } = await open();
    place(doc, page(), copied(page(), 'o5'), [100, 320]);
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: 100, y: 320 });
  });

  it('is moved by as little as keeps the whole of it on the page', async () => {
    const { doc, page, second } = await open();
    // Together they are 337 across and 34 down, on a page 792 by 612.
    place(doc, second(), copied(page(), 'o5', 'o6'), [700, 600]);
    expect(byId<ShapeObject>(second(), 'o20')).toMatchObject({ x: 455, y: 578 });
    expect(byId<TextObject>(second(), 'o21')).toMatchObject({ x: 585, y: 584 });
    place(doc, second(), copied(page(), 'o5'), [-40, -40]);
    expect(byId<ShapeObject>(second(), 'o22')).toMatchObject({ x: 0, y: 0 });
  });

  it('starts at the page’s corner when it is bigger than the page', async () => {
    const { doc, page, second } = await open();
    // The band across the second page is 672 wide, and the first page 612.
    place(doc, page(), copied(second(), 'o13'), [200, 300]);
    expect(byId<ShapeObject>(page(), 'o20')).toMatchObject({ x: 0, y: 300 });
  });

  it('goes by the rectangle a turned object covers', async () => {
    const { doc, page, second } = await open();
    doc.execute(edit.setAngle(page(), byId(page(), 'o5'), 90, measureText)!);
    place(doc, second(), copied(page(), 'o5'), [200, 100]);
    const covered = boundsOf(byId(second(), 'o20'), second(), measureText)!;
    expect([covered.left, covered.top].map((n) => Math.round(n * 100) / 100)).toEqual([200, 100]);
  });

  it('measures a text box that hugs its words where it was copied from, and again where it lands', async () => {
    const { doc, page, second } = await open();
    // 22 letters of 18 points each measure 396 across. Moved to x 480 there is room for 312, which is what is copied.
    doc.execute(edit.moveObjects(second(), ['o14'], 400, 0, measureText)!);
    expect(byId<TextObject>(second(), 'o14')).toMatchObject({ x: 480, width: 312 });
    place(doc, page(), copied(second(), 'o14'), [100, 100]);
    expect(byId<TextObject>(page(), 'o20')).toMatchObject({ x: 100, y: 100, width: 396 });
  });

  it('has nothing to do for a clip that holds nothing to paste, and takes no id', async () => {
    const { doc, page } = await open();
    const empty = clipOf(page(), [byId(page(), 'k1')], noFiles);
    expect(edit.placeObjects(page(), empty, [10, 10], (kind) => doc.newId(kind), measureText)).toBeNull();
    expect(doc.newId('o')).toBe('o20');
  });
});
