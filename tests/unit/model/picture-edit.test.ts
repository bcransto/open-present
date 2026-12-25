import { describe, expect, it } from 'vitest';
import type { AssetMap, ImageObject, LessonObject, Page, ShapeObject } from '../../../src/format';
import { clipAssets, parseClip, serializeClip, serializeLesson } from '../../../src/format';
import { LessonDocument, blankLesson, boundsOf, edit, hiddenOn, selectableOn, updateObject } from '../../../src/model';
import { ids, measureText, run } from '../../helpers/editing';
import { hundredthsFrom, numbersFrom } from '../../helpers/numbers';

/** A lesson's files with none in them: the picture's own file is not there, and a clip is made without it. */
const noFiles: AssetMap = new Map();

/**
 * A picture, carried by the editing actions that carry a rectangle. None of
 * them knows what a picture is: each asks the table of kinds.
 */

const picture: ImageObject = { id: 'o1', type: 'image', layer: 'middle', z: 0, x: 40, y: 60, width: 200, height: 150, asset: 'assets/0a1b2c.png' };
const box: ShapeObject = { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 300, y: 400, width: 100, height: 50, fill: null, stroke: '#1c2530', strokeWidth: 1 };

/** A blank Letter page with a picture `o1` and a rectangle `o2` on it. */
function open(): { doc: LessonDocument; page: () => Page } {
  const file = blankLesson();
  file.lesson.pages[0]!.objects = [picture, box];
  const doc = new LessonDocument(file);
  return { doc, page: () => doc.lesson.pages[0]! };
}

const byId = <T extends LessonObject = ImageObject>(page: Page, id: string): T => page.objects.find((object) => object.id === id) as T;

describe('a field that is taken off an object and put back', () => {
  /** Opens a lesson with one object, and says what the lesson is saved as. */
  function openWith(object: LessonObject): { doc: LessonDocument; page: () => Page; text: () => string } {
    const file = blankLesson();
    file.lesson.pages[0]!.objects = [object];
    const doc = new LessonDocument(file);
    return { doc, page: () => doc.lesson.pages[0]!, text: () => serializeLesson(doc.lesson) };
  }

  it('is where it was among the others: a picture mirrored both ways, flipped twice the same way, is saved as the same text', () => {
    for (const way of ['horizontal', 'vertical'] as const) {
      const { doc, page, text } = openWith({ ...picture, flipHorizontal: true, flipVertical: true });
      const before = text();
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      expect(text()).not.toBe(before);
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      expect(text(), way).toBe(before);
    }
  });

  it('is where it was whichever field it is: hidden, locked, turned, mirrored or grouped, each taken off and put back with the rest there', () => {
    const all = { ...picture, rotation: 30, flipHorizontal: true, flipVertical: true, group: 'g1', hidden: true, locked: true } as ImageObject;
    const thereAndBack: Array<[string, (doc: LessonDocument, page: () => Page) => void]> = [
      ['hidden', (doc, page) => {
        run(doc, edit.setStartsHidden(page(), 'o1', false));
        run(doc, edit.setStartsHidden(page(), 'o1', true));
      }],
      ['locked', (doc, page) => {
        run(doc, edit.setLocked(page(), ['o1'], false));
        run(doc, edit.setLocked(page(), ['o1'], true));
      }],
      ['rotation', (doc, page) => {
        run(doc, edit.setAngle(page(), byId(page(), 'o1'), 0, measureText, 'ignored'));
        run(doc, edit.setAngle(page(), byId(page(), 'o1'), 30, measureText, 'ignored'));
      }],
      ['flipVertical', (doc, page) => {
        run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText, 'ignored'));
        run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText, 'ignored'));
      }],
    ];
    for (const [field, change] of thereAndBack) {
      const { doc, page, text } = openWith(all);
      const before = text();
      change(doc, page);
      expect(text(), field).toBe(before);
    }
  });

  it('goes to its place with the fields at the end when it was among the object\'s other fields, as a text box from an older file has autoWidth', () => {
    const words = { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 40, y: 60, width: 100, autoWidth: true, text: 'Words', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530', hidden: true } as LessonObject;
    const { doc, page } = openWith(words);
    const fields = (): string => Object.keys(byId(page(), 'o1')).slice(-4).join(',');
    expect(fields()).toBe('italic,align,color,hidden');
    run(doc, edit.setFitsWidth(page(), byId(page(), 'o1'), false, measureText));
    run(doc, edit.setFitsWidth(page(), byId(page(), 'o1'), true, measureText));
    expect(fields()).toBe('align,color,autoWidth,hidden');
    // From there it is where it was, every time.
    run(doc, edit.setFitsWidth(page(), byId(page(), 'o1'), false, measureText));
    run(doc, edit.setFitsWidth(page(), byId(page(), 'o1'), true, measureText));
    expect(fields()).toBe('align,color,autoWidth,hidden');
  });

  it('is put after a field that is of no such sort, whatever that field is called', () => {
    // A name every object answers to without carrying it: it has no place, and nothing is put before it for having one.
    const odd = { ...picture, toString: 'kept', locked: true } as unknown as LessonObject;
    const { doc, page } = openWith(odd);
    run(doc, edit.setStartsHidden(page(), 'o1', true));
    expect(Object.keys(byId(page(), 'o1')).slice(-3)).toEqual(['toString', 'hidden', 'locked']);
  });

  it('goes last when none of the fields that come after it is there, as any new field does', () => {
    const { doc, page } = openWith(picture);
    run(doc, edit.setLocked(page(), ['o1'], true));
    run(doc, edit.setStartsHidden(page(), 'o1', true));
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText, 'ignored'));
    // Each went before those that come after it, whatever order they were put on in.
    expect(Object.keys(byId(page(), 'o1')).slice(-3)).toEqual(['flipVertical', 'hidden', 'locked']);
  });
});

describe('a turned picture resting as far from the page as a drag takes it', () => {
  it('is left by the drag on the hundredth just inside where it is cut short, not the nearest, which is a hair past', () => {
    const { doc, page } = open();
    run(doc, updateObject(page().id, 'o1', { x: 382.83, y: 439.62, width: 11.97, height: 26.31, rotation: 222.87 }));
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 5000, measureText));
    // Down the page the cut is nearer 1611.43, and that is past it.
    expect(byId(page(), 'o1')).toMatchObject({ x: 1232.77, y: 1611.42 });
    expect(edit.moveObjects(page(), ['o1'], 5000, 5000, measureText)).toBeNull();
  });

  it('is exactly back after two flips, though a drag of an earlier version left it a hair past where a drag stops', () => {
    const { doc, page } = open();
    // Where a drag put it when a move that was cut short went to the nearest hundredth.
    run(doc, updateObject(page().id, 'o1', { x: 1232.77, y: 1611.43, width: 11.97, height: 26.31, rotation: 222.87 }));
    const rested = byId(page(), 'o1');
    for (const way of ['vertical', 'horizontal'] as const) {
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      expect(byId(page(), 'o1'), way).toEqual(rested);
    }
  });

  it('is exactly back whatever picture it is, pushed as far as it goes past whichever corner of the page', () => {
    // The same numbers every run: a small generator of its own, not the clock's.
    const next = numbersFrom(20261215);
    const hundredths = hundredthsFrom(next);
    for (let round = 0; round < 2000; round++) {
      const { doc, page } = open();
      run(doc, updateObject(page().id, 'o1', { x: hundredths(50, 500), y: hundredths(50, 700), width: hundredths(5, 120), height: hundredths(5, 120), rotation: hundredths(0.01, 359.99) }));
      run(doc, edit.moveObjects(page(), ['o1'], round % 2 === 0 ? 5000 : -5000, round % 4 < 2 ? 5000 : -5000, measureText));
      const rested = byId(page(), 'o1');
      const way = round % 3 === 0 ? 'horizontal' : 'vertical';
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      run(doc, edit.flipObject(page(), byId(page(), 'o1'), way, measureText));
      expect(byId(page(), 'o1'), `${JSON.stringify(rested)} ${way}`).toEqual(rested);
    }
    // Eight thousand changes, each checked through undo and redo: over half a second of sums on a quiet machine, and
    // several times the five seconds a test has when the machine is running other tests on every core. Nothing waits.
  }, 60_000);
});

describe('an object stays within reach of the page, however many small changes are made at the limit', () => {
  /** A blank Letter page, 612 across, with this one object on it. */
  function openWith(object: LessonObject): { doc: LessonDocument; page: () => Page; right: () => number } {
    const file = blankLesson();
    file.lesson.pages[0]!.objects = [object];
    const doc = new LessonDocument(file);
    const page = (): Page => doc.lesson.pages[0]!;
    // How far past the place a drag stops at, 1224, which is a page's width clear of the page, the rectangle it covers begins.
    return { doc, page, right: () => boundsOf(page().objects[0]!, page(), measureText)!.left - 1224 };
  }
  /** What putting a place on the hundredths can cost twice over, which is as far past as anything may rest. */
  const within = 0.01 + 1e-9;

  it('holds a picture typed round by a hundredth of a degree at a time, through half a turn', () => {
    const { doc, page, right } = openWith({ ...picture, x: 300, y: 300, width: 20, height: 20, rotation: 180 });
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    expect(right()).toBeLessThanOrEqual(within);
    for (let hundredths = 17999; hundredths >= 0; hundredths--) {
      const turned = edit.setAngle(page(), page().objects[0]!, hundredths / 100, measureText);
      if (turned) doc.execute(turned);
    }
    expect(byId(page(), 'o1').rotation).toBeUndefined();
    expect(right()).toBeLessThanOrEqual(within);
  });

  it('holds a level stroke of ink turned by a hundredth of a degree nine thousand times', () => {
    const { doc, page, right } = openWith({ id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 2, points: [[300, 300, 0.5], [340, 300, 0.5]] });
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    for (let turn = 0; turn < 9000; turn++) doc.execute(edit.turnObject(page(), page().objects[0]!, 0.01, measureText)!);
    expect(right()).toBeLessThanOrEqual(within);
  });

  it('holds a thin polygon turned by a tenth of a degree nine hundred times', () => {
    const { doc, page, right } = openWith({ id: 'o1', type: 'polygon', layer: 'middle', z: 0, points: [[300, 300], [305, 300], [305, 301], [300, 301]], fill: null, stroke: '#1c2530', strokeWidth: 1 });
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    for (let turn = 0; turn < 900; turn++) doc.execute(edit.turnObject(page(), page().objects[0]!, 0.1, measureText)!);
    expect(right()).toBeLessThanOrEqual(within);
  });

  it('brings back within reach one that begins out of it, when it is flipped or turned', () => {
    const off = { ...picture, x: 1300, y: 60, width: 200, height: 150 };
    const flipped = openWith(off);
    run(flipped.doc, edit.flipObject(flipped.page(), flipped.page().objects[0]!, 'horizontal', measureText));
    expect(byId(flipped.page(), 'o1')).toMatchObject({ x: 1224, flipHorizontal: true });
    const turned = openWith(off);
    run(turned.doc, edit.turnObject(turned.page(), turned.page().objects[0]!, 180, measureText));
    expect(turned.right()).toBeLessThanOrEqual(within);
  });
});

describe('a picture, carried by the editing actions', () => {
  it('is selected on the page, moved as a drag or the arrow keys move it, and kept within reach of the page', () => {
    const { doc, page } = open();
    expect(selectableOn(page(), 'kept')).toEqual(['o1', 'o2']);
    run(doc, edit.moveObjects(page(), ['o1'], 12.345, -7, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 52.35, y: 53 });
    // It goes off the page, and no further than a page's width clear of it.
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 0, measureText));
    expect(byId(page(), 'o1').x).toBe(1224);
  });

  it('stays where it is while it is locked, and is left out of what the page offers to select', () => {
    const { doc, page } = open();
    run(doc, edit.setLocked(page(), ['o1'], true));
    expect(edit.moveObjects(page(), ['o1'], 10, 10, measureText)).toBeNull();
    expect(edit.deleteObjects(page(), ['o1'])).toBeNull();
    expect(edit.setFrameField(page(), byId(page(), 'o1'), 'width', 50, measureText)).toBeNull();
    expect(selectableOn(page(), 'kept')).toEqual(['o2']);
    run(doc, edit.moveObjects(page(), ['o1'], 10, 10, measureText, 'ignored'));
    expect(byId(page(), 'o1')).toMatchObject({ x: 50, y: 70 });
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

  it('is lined up with other objects by its box', () => {
    const { doc, page } = open();
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'right', measureText));
    expect(byId(page(), 'o1').x + 200).toBe(400);
    run(doc, edit.alignObjects(page(), ['o1', 'o2'], 'top', measureText));
    expect(byId<ShapeObject>(page(), 'o2').y).toBe(60);
  });

  it('is copied and pasted, duplicated and dragged as a copy, each copy showing the same file', () => {
    const { doc, page } = open();
    const clip = edit.copyObjects(page(), ['o1'], noFiles)!;
    run(doc, edit.pasteObjects(page(), clip, ids(doc), measureText));
    // On the page it came from, a copy lands ten points down and to the right.
    expect(byId(page(), 'o3')).toEqual({ ...picture, id: 'o3', z: 2, x: 50, y: 70 });

    run(doc, edit.duplicateObjects(page(), ['o1'], ids(doc), measureText));
    expect(byId(page(), 'o4')).toMatchObject({ x: 60, y: 80, asset: picture.asset });

    run(doc, edit.dragCopies(page(), ['o1'], 100, 200, ids(doc), measureText));
    expect(byId(page(), 'o5')).toMatchObject({ x: 140, y: 260, width: 200, height: 150, asset: picture.asset });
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
    expect(byId(page(), 'o3')).toMatchObject({ x: 40, y: 60 });
    run(doc, edit.deleteObjects(page(), ['o3']));
    expect(page().objects.map((object) => object.id)).toEqual(['o2']);
  });

  it('is dragged while teaching, which keeps where it was prepared, and goes back when the page is reset', () => {
    const { doc, page } = open();
    run(doc, edit.moveInClass(page(), ['o1'], 30, -10, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 40, y: 60, movedInClass: [30, -10] });
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o1')).toEqual(picture);
  });

  it('is turned by its handle or to a typed angle, about its middle', () => {
    const { doc, page } = open();
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 90, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 215, y: 35, rotation: 90 });
    run(doc, edit.setAngle(page(), byId(page(), 'o1'), 0, measureText));
    expect(byId(page(), 'o1')).toEqual(picture);
  });

  it('is flipped left to right and top to bottom, as one step each, and flipped back carries nothing of it', () => {
    const { doc, page } = open();
    const saved = JSON.stringify(doc.lesson);
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1')).toEqual({ ...picture, flipHorizontal: true });
    expect(doc.undoLabel).toBe('Flip');
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText));
    expect(byId(page(), 'o1')).toEqual({ ...picture, flipHorizontal: true, flipVertical: true });
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText));
    // Byte for byte what it was before it was ever flipped.
    expect(JSON.stringify(doc.lesson)).toBe(saved);
  });

  it('is flipped where it is drawn when it is turned, and not while it is locked unless locks are ignored', () => {
    const { doc, page } = open();
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 90, measureText));
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 65, y: 235, rotation: 270, flipVertical: true });

    run(doc, edit.setLocked(page(), ['o1'], true));
    expect(edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText)).toBeNull();
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'vertical', measureText, 'ignored'));
    expect(byId(page(), 'o1')).toMatchObject({ x: 215, y: 35, rotation: 90, locked: true });
    expect(byId(page(), 'o1').flipVertical).toBeUndefined();
  });

  it('keeps how it is flipped when it is moved, sized, turned, copied, duplicated with its page, and pasted from a clip', () => {
    const { doc, page } = open();
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    run(doc, edit.moveObjects(page(), ['o1'], 10, 10, measureText));
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'width', 100, measureText));
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 30, measureText));
    run(doc, edit.duplicateObjects(page(), ['o1'], ids(doc), measureText));
    run(doc, edit.dragCopies(page(), ['o1'], 40, 0, ids(doc), measureText));
    const clip = parseClip(serializeClip(edit.copyObjects(page(), ['o1'], noFiles)!));
    if (!clip.ok) throw new Error('The clip did not read back.');
    run(doc, edit.pasteObjects(page(), clip.clip, ids(doc), measureText));
    run(doc, edit.duplicatePage(doc.lesson, page(), (prefix) => doc.newId(prefix)));
    const pictures = doc.lesson.pages.flatMap((each) => each.objects).filter((object) => object.type === 'image') as ImageObject[];
    expect(pictures).toHaveLength(8);
    for (const each of pictures) expect(each, each.id).toMatchObject({ flipHorizontal: true, rotation: 30, width: 100 });
    for (const each of pictures) expect(each.flipVertical, each.id).toBeUndefined();
  });

  it('is flipped by itself when it is in a group, as its row selects it by itself', () => {
    const { doc, page } = open();
    run(doc, edit.groupObjects(page(), ['o1', 'o2'], () => doc.newId('g')));
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 40, y: 60, flipHorizontal: true, group: 'g1' });
    expect(byId<ShapeObject>(page(), 'o2')).toEqual({ ...box, group: 'g1' });
  });

  it('is placed by typed numbers, and a typed width or height takes the other with it', () => {
    const { doc, page } = open();
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'x', 72.5, measureText));
    expect(byId(page(), 'o1').x).toBe(72.5);
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'width', 100, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 72.5, y: 60, width: 100, height: 75 });
    run(doc, edit.setFrameField(page(), byId(page(), 'o1'), 'height', 150, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ width: 200, height: 150 });
  });

  it('is resized by a corner, in proportion or not, as one step called Resize', () => {
    const { doc, page } = open();
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [340, 300], true, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ x: 40, y: 60, width: 320, height: 240 });
    expect(doc.undoLabel).toBe('Resize');
    run(doc, edit.resizeObject(page(), byId(page(), 'o1'), 'bottom-right', [140, 300], false, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ width: 100, height: 240 });
    expect(edit.resizeObject(page(), byId(page(), 'o1'), 'right', [300, 300], false, measureText)).toBeNull();
  });
});

describe('adding a picture', () => {
  const photo = { asset: 'assets/4d5e6f.jpg', width: 1080, height: 720 };
  /** The file the picture already on the page shows, 200 pixels by 150. */
  const small = { asset: picture.asset, width: 200, height: 150 };

  it('puts it on Middle, on top, in the middle of the page, brought down to fit, as one step called Add Picture', () => {
    const { doc, page } = open();
    run(doc, edit.addPicture(page(), 'o3', photo, null, measureText));
    expect(byId(page(), 'o3')).toEqual({ id: 'o3', type: 'image', layer: 'middle', z: 2, x: 36, y: 216, width: 540, height: 360, asset: 'assets/4d5e6f.jpg' });
    expect(doc.undoLabel).toBe('Add Picture');
    // Its fields are in the one order, so that it is saved as the same text however it was added.
    expect(Object.keys(byId(page(), 'o3'))).toEqual(['id', 'type', 'layer', 'z', 'x', 'y', 'width', 'height', 'asset']);
  });

  it('puts it with its middle where it was dropped, even exactly on another picture', () => {
    const { doc, page } = open();
    run(doc, edit.addPicture(page(), 'o3', small, [140, 135], measureText));
    expect(byId(page(), 'o3')).toMatchObject({ x: 40, y: 60, width: 200, height: 150 });
  });

  it('steps a picture given no place aside from one that is exactly there, as a paste lands, so that both can be seen', () => {
    const { doc, page } = open();
    run(doc, edit.addPicture(page(), 'o3', small, null, measureText));
    run(doc, edit.addPicture(page(), 'o4', small, null, measureText));
    run(doc, edit.addPicture(page(), 'o5', small, null, measureText));
    expect(['o3', 'o4', 'o5'].map((id) => [byId(page(), id).x, byId(page(), id).y])).toEqual([[206, 321], [216, 331], [226, 341]]);
  });

  it('is refused by the lesson, which is left as it was, if its file is not one inside the lesson', () => {
    const { doc, page } = open();
    const before = JSON.stringify(doc.lesson);
    expect(() => doc.execute(edit.addPicture(page(), 'o3', { ...photo, asset: 'https://example.com/cat.png' }, null, measureText))).toThrow(
      'The new object is not valid: asset must be a file inside assets/.',
    );
    expect(JSON.stringify(doc.lesson)).toBe(before);
  });
});

describe('copying a picture to another lesson', () => {
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const other = new Uint8Array([9, 9, 9]);

  /** The lesson with the picture's file in its files, beside one that nothing on the page shows. */
  function withItsFile(): { doc: LessonDocument; page: () => Page } {
    const opened = open();
    opened.doc.assets.set(picture.asset, png);
    opened.doc.assets.set('assets/ffffff.pdf', other);
    return opened;
  }

  it('puts the picture’s file on the clipboard with it, and no other file of the lesson’s', () => {
    const { doc, page } = withItsFile();
    const clip = edit.copyObjects(page(), ['o1', 'o2'], doc.assets)!;
    expect([...clipAssets(clip)]).toEqual([[picture.asset, png]]);
    // A copy of what needs no file brings none.
    expect(edit.copyObjects(page(), ['o2'], doc.assets)).not.toHaveProperty('assets');
  });

  it('brings the file to the lesson it is pasted into, where the picture then shows it', () => {
    const { doc, page } = withItsFile();
    // As it crosses to another window: as text.
    const text = serializeClip(edit.cutObjects(page(), ['o1'], doc.assets)!.clip);

    const second = new LessonDocument(blankLesson());
    const read = parseClip(text);
    if (!read.ok) throw new Error(read.why);
    second.takeAssets(clipAssets(read.clip));
    run(second, edit.pasteObjects(second.lesson.pages[0]!, read.clip, () => second.newId('o'), measureText));

    expect(second.lesson.pages[0]!.objects).toEqual([{ ...picture, z: 0 }]);
    expect([...second.assets]).toEqual([[picture.asset, png]]);
  });

  it('leaves a file the lesson already holds as it is, and gives a read-only lesson none', () => {
    const mine = new Uint8Array([1]);
    const second = new LessonDocument(blankLesson());
    second.assets.set(picture.asset, mine);
    second.takeAssets(new Map([[picture.asset, png], ['assets/000000.svg', other]]));
    expect(second.assets.get(picture.asset)).toBe(mine);
    expect(second.assets.get('assets/000000.svg')).toBe(other);

    const readOnly = new LessonDocument(blankLesson(), { readOnly: true });
    readOnly.takeAssets(new Map([[picture.asset, png]]));
    expect(readOnly.assets.size).toBe(0);
  });
});
