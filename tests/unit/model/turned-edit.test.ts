import { describe, expect, it } from 'vitest';
import type { AssetMap, InkObject, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import { LessonDocument, angleOf, edit, inkMiddle, landing, limitMove, measure, updateObject } from '../../../src/model';
import { boundsOf } from '../../../src/model/kinds';
import { turnedAbout } from '../../../src/model/geometry';
import { facePatch } from '../../../src/model/turn';
import { heldInClass } from '../../../src/model/in-class';
import { measureText, run } from '../../helpers/editing';

/** No files: none of the objects these tests copy needs one. */
const noFiles: AssetMap = new Map();

/**
 * The editing actions on objects that are turned, run on a lesson with no
 * screen: that each carries a turned object as it carries any other, and
 * keeps it within reach of the page by the rectangle it covers.
 */

const look = { layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
/** 200 by 100 from (300, 300), turned a quarter turn: it covers 200..300 across and 300..500 down. */
const quarter: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: 300, y: 300, width: 200, height: 100, rotation: 90 };
/** Not turned, for comparison. */
const upright: ShapeObject = { id: 'o2', type: 'shape', shape: 'rect', ...look, z: 1, x: 300, y: 600, width: 200, height: 100 };
/** Ten letters, 100 by 25, upside down about (400, 200): it covers 300..400 across and 175..200 down. */
const upsideDown: TextObject = { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 400, y: 200, width: 100, text: 'Ten digits', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530', rotation: 180 };
/** A button turned 30 degrees, and its answer, which starts hidden. */
const button: ShapeObject = { id: 'o4', type: 'shape', shape: 'ellipse', ...look, z: 3, x: 100, y: 100, width: 80, height: 40, rotation: 30, label: 'Show', onTap: { toggle: ['o3'] } };

function open(objects: LessonObject[] = [quarter, upright, upsideDown, button], size: [number, number] = [612, 792]): { doc: LessonDocument; page: () => Page } {
  const page: Page = { id: 'p1', size, background: null, objects: structuredClone(objects) };
  const doc = new LessonDocument({ lesson: { format: 'openpresent', formatVersion: 2, title: 'Turned', pages: [page] }, assets: new Map() });
  return { doc, page: () => doc.lesson.pages[0]! };
}

const byId = <T extends LessonObject = LessonObject>(page: Page, id: string): T => page.objects.find((object) => object.id === id) as T;

describe('the point an object is taken hold of by where it is drawn while teaching', () => {
  const { page } = open();
  const gripInClass = (object: LessonObject, on: Page, measure: typeof measureText) => heldInClass(object, on, new Set(), measure)?.grip ?? null;
  const rounded = (point: readonly [number, number] | null) => point?.map((each) => Math.round(each * 1e6) / 1e6);

  it('is the middle of one that is not turned', () => {
    expect(gripInClass(upright, page(), measureText)).toEqual([400, 650]);
  });

  it('is the middle of what a turned one covers, turned with it', () => {
    expect(rounded(gripInClass(quarter, page(), measureText))).toEqual([250, 400]);
    expect(rounded(gripInClass(upsideDown, page(), measureText))).toEqual([350, 187.5]);
  });

  it('is as far from there as it was dragged, while teaching', () => {
    expect(rounded(gripInClass({ ...quarter, movedInClass: [15, -5] }, page(), measureText))).toEqual([265, 395]);
    expect(gripInClass({ ...upright, movedInClass: [15, -5] }, page(), measureText)).toEqual([415, 645]);
  });

  it('is nothing for a kind of object from a newer build', () => {
    expect(gripInClass({ id: 'o9', type: 'star', layer: 'middle', z: 0 }, page(), measureText)).toBeNull();
  });

  it('comes with whether the object is showing, by the ids that are hidden now', () => {
    expect(heldInClass(upright, page(), new Set(), measureText)).toEqual({ grip: [400, 650], shown: true });
    expect(heldInClass(upright, page(), new Set(['o2']), measureText)).toEqual({ grip: [400, 650], shown: false });
  });
});

describe('moving a turned object', () => {
  it('moves its corner, and leaves its angle and size alone', () => {
    const { doc, page } = open();
    run(doc, edit.moveObjects(page(), ['o1'], 10.004, -20, measureText));
    expect(byId(page(), 'o1')).toEqual({ ...quarter, x: 310, y: 280 });
  });

  it('stops where the rectangle it covers is a page clear of the page to the left or above, not where its own corner would be', () => {
    const { doc, page } = open();
    // It covers as far as 300 across, so it can go 300 and the page's 612 to the left, and its corner is at 300 too.
    run(doc, edit.moveObjects(page(), ['o1'], -5000, 0, measureText));
    expect(byId<ShapeObject>(page(), 'o1').x).toBe(-612);
    // The text covers as far as 200 down, where its own corner is, upside down.
    run(doc, edit.moveObjects(page(), ['o3'], 0, -5000, measureText));
    expect(byId<TextObject>(page(), 'o3').y).toBe(-792);
  });

  it('stops where that rectangle is a page clear of the page to the right or below', () => {
    const { doc, page } = open();
    run(doc, edit.moveObjects(page(), ['o1'], 5000, 5000, measureText));
    // The rectangle's left is at 1224 and its top at 1584: the corner is 100 further right.
    expect(byId(page(), 'o1')).toMatchObject({ x: 1324, y: 1584 });
  });

  it('moves several together by one amount, cut short for whichever stops first', () => {
    const { doc, page } = open();
    // The turned one covers as far as 300 across and the other as far as 500, so the turned one stops them.
    run(doc, edit.moveObjects(page(), ['o1', 'o2'], -5000, 0, measureText));
    expect(byId<ShapeObject>(page(), 'o1').x).toBe(-612);
    expect(byId<ShapeObject>(page(), 'o2').x).toBe(-612);
  });

  it('is cut short the same way before it is saved, as a drag shows it', () => {
    const { page } = open();
    const covers = measure([quarter, upright], page(), measureText).map(({ bounds }) => bounds);
    expect(limitMove(covers, [-5000, 0], page().size)).toEqual([-912, 0]);
  });
});

describe('dragging a turned object while teaching, and resetting the page', () => {
  it('keeps where it was prepared and its angle, and saves how far it went', () => {
    const { doc, page } = open();
    run(doc, edit.moveInClass(page(), ['o1'], 25, 30, measureText, new Set()));
    expect(byId(page(), 'o1')).toEqual({ ...quarter, movedInClass: [25, 30] });
  });

  it('is cut short by its middle where it is drawn in class, the same on all four sides', () => {
    const { doc, page } = open();
    // Turned a quarter, it covers 100 across and 200 down, from (200, 300), whatever its own width and height say: its middle is at (250, 400).
    run(doc, edit.moveInClass(page(), ['o1'], -150, 0, measureText, new Set()));
    run(doc, edit.moveInClass(page(), ['o1'], -150, 0, measureText, new Set()));
    // 220 to the left is as far as it goes: its middle is then thirty points in from the edge.
    expect(byId(page(), 'o1').movedInClass).toEqual([-220, 0]);
    run(doc, edit.moveInClass(page(), ['o1'], 5000, 0, measureText, new Set()));
    expect(byId(page(), 'o1').movedInClass).toEqual([332, 0]);
    run(doc, edit.moveInClass(page(), ['o1'], 0, -5000, measureText, new Set()));
    expect(byId(page(), 'o1').movedInClass).toEqual([332, -370]);
    run(doc, edit.moveInClass(page(), ['o1'], 0, 5000, measureText, new Set()));
    expect(byId(page(), 'o1').movedInClass).toEqual([332, 362]);
  });

  it('holds a turned text box by the middle of its words where they are drawn, not by its own corner', () => {
    // Upside down, the ten letters cover 100 across and 25 down, from (300, 175): their middle is at (350, 187.5), and the box's own corner at (400, 200).
    const { doc, page } = open();
    run(doc, edit.moveInClass(page(), ['o3'], -5000, -5000, measureText, new Set()));
    expect(byId(page(), 'o3').movedInClass).toEqual([-320, -157.5]);
    run(doc, edit.moveInClass(page(), ['o3'], 5000, 5000, measureText, new Set()));
    expect(byId(page(), 'o3').movedInClass).toEqual([232, 574.5]);
  });

  it('goes back to where it was prepared, still turned, when the page is reset', () => {
    const { doc, page } = open();
    doc.execute(edit.moveInClass(page(), ['o1', 'o4'], 25, 30, measureText, new Set())!);
    run(doc, edit.resetPage(page()));
    expect(byId(page(), 'o1')).toEqual(quarter);
    expect(byId(page(), 'o4')).toEqual(button);
  });
});

describe('copies of a turned object', () => {
  const ids = (): (() => string) => {
    let next = 50;
    return () => `o${next++}`;
  };

  it('are turned as it is when pasted, and a pasted button shows the pasted answer', () => {
    const { doc, page } = open();
    const clip = edit.copyObjects(page(), ['o3', 'o4'], noFiles)!;
    run(doc, edit.pasteObjects(page(), clip, ids(), measureText));
    // On the page they came from, ten points down and to the right.
    expect(byId(page(), 'o50')).toEqual({ ...upsideDown, id: 'o50', z: 4, x: 410, y: 210 });
    expect(byId(page(), 'o51')).toEqual({ ...button, id: 'o51', z: 5, x: 110, y: 110, onTap: { toggle: ['o50'] } });
  });

  it('are turned as it is when duplicated', () => {
    const { doc, page } = open();
    run(doc, edit.duplicateObjects(page(), ['o1'], ids(), measureText));
    expect(byId(page(), 'o50')).toEqual({ ...quarter, id: 'o50', z: 4, x: 310, y: 310 });
  });

  it('are turned as it is when dragged off with Option, and stop where a move would', () => {
    const { doc, page } = open();
    run(doc, edit.dragCopies(page(), ['o1'], -5000, 40, ids(), measureText));
    expect(byId(page(), 'o50')).toEqual({ ...quarter, id: 'o50', z: 4, x: -612, y: 340 });
    expect(byId(page(), 'o1')).toEqual(quarter);
  });

  it('land where they were on a smaller page they are within reach of, off it or not', () => {
    const { page } = open([], [300, 300]);
    expect(landing(page(), [quarter], measureText)).toEqual([[0, 0]]);
  });

  it('are brought back within reach of a smaller page by the rectangle they cover', () => {
    const { page } = open([], [90, 90]);
    // It covers from 200 across and 300 down: a page 90 each way is within reach as far as 180.
    expect(landing(page(), [quarter], measureText)).toEqual([[-20, -120]]);
    // Not turned, it would cover from 300 across.
    expect(landing(page(), [{ ...quarter, rotation: undefined } as LessonObject], measureText)).toEqual([[-120, -120]]);
  });
});

describe('making a page smaller under a turned object', () => {
  it('brings it back by the rectangle it covers', () => {
    const { doc, page } = open([quarter]);
    run(doc, edit.setPageSize(page(), [90, 400], measureText));
    // The rectangle's left edge, at 200, comes back to 180: a page's width clear of the page. Its top, at 300, is on the page.
    expect(byId(page(), 'o1')).toEqual({ ...quarter, x: 280 });
  });
});

describe('turning, setting an angle and flipping, as editing actions', () => {
  /** 200 by 100 from (200, 300), upright: its middle is (300, 350). */
  const rect: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: 200, y: 300, width: 200, height: 100 };
  const line: ShapeObject = { id: 'o2', type: 'shape', shape: 'line', ...look, z: 1, x: 100, y: 500, width: 200, height: 0 };
  const text: TextObject = { ...upsideDown, id: 'o3', x: 100, y: 600, rotation: undefined } as TextObject;
  const ink: InkObject = { id: 'o4', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 700, 0.3], [200, 700, 0.9], [100, 740, 0.5], [200, 740, 0.5]] };
  const classInk: InkObject = { ...ink, id: 'k1', layer: 'class' };
  const all = [rect, line, text, ink, classInk];
  const get = (page: Page, id: string) => byId(page, id);

  it('turns an object about its middle as one step, named Turn', () => {
    const { doc, page } = open(all);
    run(doc, edit.turnObject(page(), get(page(), 'o1'), 90, measureText));
    expect(doc.undoLabel).toBe('Turn');
    expect(byId(page(), 'o1')).toEqual({ ...rect, x: 350, y: 250, rotation: 90 });
    run(doc, edit.turnObject(page(), get(page(), 'o2'), 90, measureText));
    expect(byId(page(), 'o2')).toEqual({ ...line, x: 200, y: 400, width: 0, height: 200 });
    // A stroke saves the angle, after the fields it had, and its points are the very ones it had.
    const drawn = byId<InkObject>(page(), 'o4').points;
    run(doc, edit.turnObject(page(), get(page(), 'o4'), 180, measureText));
    expect(byId(page(), 'o4')).toEqual({ ...ink, rotation: 180 });
    expect(byId<InkObject>(page(), 'o4').points).toBe(drawn);
  });

  it('saves a turned object with its angle after the fields it had, and takes the angle out again when it is upright', () => {
    const { doc, page } = open(all);
    run(doc, edit.turnObject(page(), get(page(), 'o1'), 30, measureText));
    expect(Object.keys(byId(page(), 'o1')).at(-1)).toBe('rotation');
    run(doc, edit.turnObject(page(), get(page(), 'o1'), -30, measureText));
    expect(byId(page(), 'o1')).not.toHaveProperty('rotation');
  });

  it('sets the angle typed for a text box, a shape, a line or a stroke of ink, whatever it was', () => {
    const { doc, page } = open(all);
    run(doc, edit.setAngle(page(), get(page(), 'o1'), 45, measureText));
    expect(byId<ShapeObject>(page(), 'o1').rotation).toBe(45);
    run(doc, edit.setAngle(page(), get(page(), 'o1'), 90, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ rotation: 90 });
    expect(Math.abs(byId<ShapeObject>(page(), 'o1').x - 350)).toBeLessThanOrEqual(0.01);
    run(doc, edit.setAngle(page(), get(page(), 'o3'), 270, measureText));
    expect(byId<TextObject>(page(), 'o3').rotation).toBe(270);
    run(doc, edit.setAngle(page(), get(page(), 'o2'), 90, measureText));
    expect(byId(page(), 'o2')).toEqual({ ...line, x: 200, y: 400, width: 0, height: 200 });
    run(doc, edit.setAngle(page(), get(page(), 'o4'), 33, measureText));
    expect(byId(page(), 'o4')).toEqual({ ...ink, rotation: 33 });
  });

  it('sets a line exactly level or upright when that is typed, even one that already shows that angle', () => {
    // A point down in 200 across shows 0.29 degrees. A hundredth of a point down shows 0, and is still not level.
    for (const height of [1, 0.01, -0.02]) {
      const { doc, page } = open([{ ...line, height }]);
      run(doc, edit.setAngle(page(), get(page(), 'o2'), 0, measureText));
      expect(byId(page(), 'o2'), String(height)).toMatchObject({ height: 0 });
      expect(byId<ShapeObject>(page(), 'o2').width, String(height)).toBeCloseTo(200, 1);
      run(doc, edit.setAngle(page(), get(page(), 'o2'), 90, measureText));
      expect(byId(page(), 'o2'), String(height)).toMatchObject({ width: 0 });
      run(doc, edit.setAngle(page(), get(page(), 'o2'), 180, measureText));
      expect(byId(page(), 'o2'), String(height)).toMatchObject({ height: 0 });
    }
    // One that is exactly level already has nothing to do.
    const { page } = open(all);
    expect(edit.setAngle(page(), get(page(), 'o2'), 0, measureText)).toBeNull();
  });

  it('sets a line exactly level or upright wherever its ends are on the hundredths', () => {
    // Two that were found a hundredth out: their middles are half-way between two hundredths.
    for (const ends of [{ x: 331.03, y: 360.96, width: 39.75, height: 148.76 }, { x: 231.66, y: 363.57, width: -36.91, height: 1.35 }]) {
      const { doc, page } = open([{ ...line, ...ends }]);
      run(doc, edit.setAngle(page(), get(page(), 'o2'), 90, measureText));
      expect(byId(page(), 'o2'), JSON.stringify(ends)).toMatchObject({ width: 0 });
      expect(byId<ShapeObject>(page(), 'o2').height).toBeGreaterThan(0);
    }
    // And a few thousand more, every one with ends on the hundredths, set to each quarter in turn.
    let seed = 12345;
    const random = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const hundredth = (from: number, to: number): number => Math.round((from + random() * (to - from)) * 100) / 100;
    const { page } = open(all);
    for (let each = 0; each < 3000; each++) {
      const odd: ShapeObject = { ...line, x: hundredth(150, 450), y: hundredth(200, 550), width: hundredth(-150, 150), height: hundredth(-150, 150) };
      if (Math.hypot(odd.width, odd.height) < 1) continue;
      for (const angle of [0, 90, 180, 270]) {
        const faced = { ...odd, ...facePatch(odd, angle, page(), measureText) };
        const what = `${JSON.stringify([odd.x, odd.y, odd.width, odd.height])} to ${angle}`;
        if (angle % 180 === 0) expect(faced.height, what).toBe(0);
        else expect(faced.width, what).toBe(0);
        expect(angleOf(faced), what).toBe(angle);
      }
    }
  });

  it('takes any number of degrees for an angle, and keeps what it saves from 0 up to 360', () => {
    const { doc, page } = open(all);
    run(doc, edit.setAngle(page(), get(page(), 'o1'), -30, measureText));
    expect(byId<ShapeObject>(page(), 'o1').rotation).toBe(330);
    run(doc, edit.setAngle(page(), get(page(), 'o1'), 400, measureText));
    expect(byId<ShapeObject>(page(), 'o1').rotation).toBe(40);
    run(doc, edit.setAngle(page(), get(page(), 'o1'), 360, measureText));
    expect(byId(page(), 'o1')).not.toHaveProperty('rotation');
  });

  it('has nothing to do for the angle it has already, and for no turn', () => {
    const { page } = open(all);
    expect(edit.setAngle(page(), get(page(), 'o1'), 0, measureText)).toBeNull();
    expect(edit.setAngle(page(), get(page(), 'o1'), 720, measureText)).toBeNull();
    expect(edit.turnObject(page(), get(page(), 'o1'), 0, measureText)).toBeNull();
    expect(edit.setAngle(page(), get(page(), 'o4'), 360, measureText)).toBeNull();
  });

  it('flips a line or a stroke as one step, named Flip, and nothing else', () => {
    const { doc, page } = open(all);
    run(doc, edit.flipObject(page(), get(page(), 'o4'), 'horizontal', measureText));
    expect(doc.undoLabel).toBe('Flip');
    expect(byId<InkObject>(page(), 'o4').points).toEqual([[200, 700, 0.3], [100, 700, 0.9], [200, 740, 0.5], [100, 740, 0.5]]);
    run(doc, edit.flipObject(page(), get(page(), 'o2'), 'horizontal', measureText));
    expect(byId(page(), 'o2')).toEqual({ ...line, x: 300, width: -200 });
    // A level line flipped top to bottom is where it was.
    expect(edit.flipObject(page(), get(page(), 'o2'), 'vertical', measureText)).toBeNull();
    expect(edit.flipObject(page(), get(page(), 'o1'), 'horizontal', measureText)).toBeNull();
    expect(edit.flipObject(page(), get(page(), 'o3'), 'vertical', measureText)).toBeNull();
  });

  it('passes over a locked object, unless locks are being ignored', () => {
    const { doc, page } = open([{ ...rect, locked: true }, { ...line, locked: true }]);
    expect(edit.turnObject(page(), get(page(), 'o1'), 30, measureText)).toBeNull();
    expect(edit.setAngle(page(), get(page(), 'o1'), 30, measureText)).toBeNull();
    expect(edit.flipObject(page(), get(page(), 'o2'), 'horizontal', measureText)).toBeNull();
    run(doc, edit.turnObject(page(), get(page(), 'o1'), 30, measureText, 'ignored'));
    run(doc, edit.setAngle(page(), get(page(), 'o1'), 60, measureText, 'ignored'));
    run(doc, edit.flipObject(page(), get(page(), 'o2'), 'horizontal', measureText, 'ignored'));
    expect(byId(page(), 'o1')).toMatchObject({ rotation: 60, locked: true });
  });

  it('never turns or flips one stroke of class ink', () => {
    const { page } = open(all);
    expect(edit.turnObject(page(), get(page(), 'k1'), 30, measureText)).toBeNull();
    expect(edit.setAngle(page(), get(page(), 'k1'), 30, measureText)).toBeNull();
    expect(edit.flipObject(page(), get(page(), 'k1'), 'horizontal', measureText)).toBeNull();
  });

  it('keeps everything else an object has: its links, its lock, where it was dragged in class', () => {
    const { doc, page } = open([{ ...rect, hidden: true, movedInClass: [5, 5], onTap: { toggle: ['o2'] } }, line]);
    run(doc, edit.turnObject(page(), get(page(), 'o1'), 90, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ hidden: true, movedInClass: [5, 5], onTap: { toggle: ['o2'] }, rotation: 90, width: 200, height: 100 });
  });
});

describe('turning or flipping an object that is off the page, about a middle that is out of reach of it', () => {
  /** 200 by 20 from (1200, 300) on a page 612 wide: its near end is 24 points within reach of the page, which ends at 1224, and its middle, (1300, 310), is not. */
  const hanging: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, z: 0, x: 1200, y: 300, width: 200, height: 20 };
  /** From (300, 300) level to (800, 300): its start is on the page and its end is not. */
  const reaching: ShapeObject = { id: 'o2', type: 'shape', shape: 'line', ...look, z: 1, x: 300, y: 300, width: 500, height: 0 };

  it('brings it back until the rectangle it covers is a page clear of the page and no more, as a drag would leave it', () => {
    const { doc, page } = open([hanging, reaching]);
    // Stood on end about (1300, 310) it would cover 1290 to 1310 across: none of it within reach.
    run(doc, edit.turnObject(page(), byId(page(), 'o1'), 90, measureText));
    expect(byId(page(), 'o1')).toMatchObject({ rotation: 90, width: 200, height: 20 });
    expect(boundsOf(byId(page(), 'o1'), page(), measureText)).toMatchObject({ left: 1224, top: 210 });
    expect(doc.undoLabel).toBe('Turn');
    doc.undo();
    expect(byId(page(), 'o1')).toEqual(hanging);
  });

  it('does the same for an angle that is typed', () => {
    const { doc, page } = open([hanging, reaching]);
    run(doc, edit.setAngle(page(), byId(page(), 'o1'), 90, measureText));
    expect(boundsOf(byId(page(), 'o1'), page(), measureText)).toMatchObject({ left: 1224, top: 210 });
  });

  it('goes by what a line covers, not where it starts: one that covers the same after a flip or half a turn is not moved', () => {
    const { doc, page } = open([hanging, reaching]);
    // Flipped left to right it starts at 800 and runs back to 300: the same line to look at.
    run(doc, edit.flipObject(page(), byId(page(), 'o2'), 'horizontal', measureText));
    expect(byId(page(), 'o2')).toEqual({ ...reaching, x: 800, width: -500 });
    // And twice is exactly back.
    run(doc, edit.flipObject(page(), byId(page(), 'o2'), 'horizontal', measureText));
    expect(byId(page(), 'o2')).toEqual(reaching);
    run(doc, edit.turnObject(page(), byId(page(), 'o2'), 180, measureText));
    expect(byId(page(), 'o2')).toEqual({ ...reaching, x: 800, width: -500 });
  });

  it('brings back a line that a turn would leave wholly out of reach to the left of the page or above it', () => {
    /** From a page's width left of the page, which is the limit, level, to 500 points beyond it. A drag can leave one so. */
    const offLeft: ShapeObject = { ...reaching, id: 'o3', x: -612, y: 300, width: -500, height: 0 };
    /** From 5 points inside the limit above the page, straight up, to 495 points beyond it. */
    const offTop: ShapeObject = { ...reaching, id: 'o4', x: 300, y: -787, width: 0, height: -500 };
    const { doc, page } = open([offLeft, offTop]);
    // Stood on end about its middle, 250 points beyond the limit, it would be nowhere within reach.
    run(doc, edit.setAngle(page(), byId(page(), 'o3'), 90, measureText));
    expect(byId(page(), 'o3')).toEqual({ ...offLeft, x: -612, y: 50, width: 0, height: 500 });
    run(doc, edit.setAngle(page(), byId(page(), 'o4'), 0, measureText));
    expect(byId(page(), 'o4')).toEqual({ ...offTop, x: 50, y: -792, width: 500, height: 0 });
  });

  it('leaves a line where it is that still reaches the page after a flip, even at its very edge', () => {
    const offLeft: ShapeObject = { ...reaching, id: 'o3', x: 0, y: 300, width: -500, height: 0 };
    const { doc, page } = open([offLeft]);
    run(doc, edit.flipObject(page(), byId(page(), 'o3'), 'horizontal', measureText));
    expect(byId(page(), 'o3')).toEqual({ ...offLeft, x: -500, width: 500 });
  });

  it('leaves one that stays on the page with its middle where it was', () => {
    const { doc, page } = open();
    run(doc, edit.turnObject(page(), byId(page(), 'o2'), 90, measureText));
    // 200 by 100 from (300, 600): its middle, (400, 650), has not moved.
    expect(byId(page(), 'o2')).toEqual({ ...upright, x: 450, y: 550, rotation: 90 });
  });
});

describe('changing a turned rectangle into a line', () => {
  it('makes the line along its diagonal as it is drawn, turned, and drops the angle a line cannot have', () => {
    const { doc, page } = open([quarter]);
    run(doc, edit.restyleShapes(page(), ['o1'], { shape: 'line' }));
    // From its corner at (300, 300) to the corner opposite, which a quarter turn put at (200, 500).
    expect(byId(page(), 'o1')).toEqual({ ...quarter, shape: 'line', width: -100, height: 200, rotation: undefined });
    expect(byId(page(), 'o1')).not.toHaveProperty('rotation');
  });

  it('keeps the angle when it becomes an ellipse, or only changes colour', () => {
    const { doc, page } = open([quarter]);
    run(doc, edit.restyleShapes(page(), ['o1'], { shape: 'ellipse', fill: null }));
    expect(byId(page(), 'o1')).toEqual({ ...quarter, shape: 'ellipse', fill: null });
  });

  it('changes one that is not turned as it always did', () => {
    const { doc, page } = open([upright]);
    run(doc, edit.restyleShapes(page(), ['o2'], { shape: 'line' }));
    expect(byId(page(), 'o2')).toEqual({ ...upright, shape: 'line' });
  });
});

describe('changing a shape into a line, or a line into a shape, whatever the file said of it', () => {
  it('drops an angle of 0 that a file gave a rectangle, which a line cannot have', () => {
    // The app never writes an angle of 0, but the format allows it, and another tool may.
    const written = { ...upright, rotation: 0 } as ShapeObject;
    const { doc, page } = open([written]);
    run(doc, edit.restyleShapes(page(), ['o2'], { shape: 'line' }));
    expect(byId(page(), 'o2')).toEqual({ ...upright, shape: 'line', rotation: undefined });
    expect(byId(page(), 'o2')).not.toHaveProperty('rotation', 0);
  });

  it('makes a line that runs up or to the left into the rectangle it covers, which has no size less than nothing', () => {
    /** From (300, 400) up and to the left, to (200, 250). */
    const back: ShapeObject = { id: 'o1', type: 'shape', shape: 'line', ...look, z: 0, x: 300, y: 400, width: -100, height: -150 };
    for (const shape of ['rect', 'ellipse'] as const) {
      const { doc, page } = open([back]);
      run(doc, edit.restyleShapes(page(), ['o1'], { shape }));
      expect(byId(page(), 'o1'), shape).toEqual({ ...back, shape, x: 200, y: 250, width: 100, height: 150 });
    }
  });

  it('leaves a line that runs down and to the right where it is', () => {
    const forward: ShapeObject = { id: 'o1', type: 'shape', shape: 'line', ...look, z: 0, x: 200, y: 250, width: 100, height: 150 };
    const { doc, page } = open([forward]);
    run(doc, edit.restyleShapes(page(), ['o1'], { shape: 'rect' }));
    expect(byId(page(), 'o1')).toEqual({ ...forward, shape: 'rect' });
  });
});

describe('a turned stroke of ink, carried by the other editing actions', () => {
  /** Level from (100, 200) to (300, 200), turned a quarter turn about (200, 200): it stands from (200, 100) to (200, 300), 4 wide. */
  const standing: InkObject = { id: 'o1', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 200, 0.5], [300, 200, 0.5]], rotation: 90 };

  it('is moved by moving its points, and keeps its angle', () => {
    const { doc, page } = open([standing]);
    run(doc, edit.moveObjects(page(), ['o1'], 10, -20, measureText));
    expect(byId(page(), 'o1')).toEqual({ ...standing, points: [[110, 180, 0.5], [310, 180, 0.5]] });
  });

  it('is kept within reach of the page by the rectangle it covers as drawn', () => {
    const { doc, page } = open([standing]);
    // It covers as far as 202 across and 302 down, though its points run to 300 across.
    run(doc, edit.moveObjects(page(), ['o1'], -5000, -5000, measureText));
    expect(byId<InkObject>(page(), 'o1').points[0]).toEqual([-714, -894, 0.5]);
  });

  it('is rubbed out where it is drawn, and not where it lay before it was turned', () => {
    const { page } = open([standing]);
    expect([...edit.rubbedBy(page(), new Map(), [190, 120], [210, 120], 2, true).keys()]).toEqual(['o1']);
    expect(edit.rubbedBy(page(), new Map(), [120, 190], [120, 210], 2, true).size).toBe(0);
  });

  it('is left in two parts by a rub across it, each turned as far and drawn where it was', () => {
    const { doc, page } = open([standing]);
    // Across it a fifth of the way down, with a reach of 3 either side.
    run(doc, edit.rubOut(page(), edit.rubbedBy(page(), new Map(), [190, 140], [210, 140], 1, true), () => 'o2'));
    const [top, bottom] = [byId<InkObject>(page(), 'o1'), byId<InkObject>(page(), 'o2')];
    expect(top.rotation).toBe(90);
    expect(bottom.rotation).toBe(90);
    const drawn = (stroke: InkObject): Array<[number, number]> => stroke.points.map(([x, y]) => turnedAbout([x, y], inkMiddle(stroke.points), 90));
    expect(drawn(top)).toEqual([[200, 100], [200, 137]]);
    expect(drawn(bottom)).toEqual([[200, 143], [200, 300]]);
  });

  it('is copied turned, by a paste, a duplicate and a drag with Option', () => {
    const { doc, page } = open([standing]);
    let next = 50;
    const newId = (): string => `o${next++}`;
    run(doc, edit.pasteObjects(page(), edit.copyObjects(page(), ['o1'], noFiles)!, newId, measureText));
    run(doc, edit.duplicateObjects(page(), ['o1'], newId, measureText));
    run(doc, edit.dragCopies(page(), ['o1'], 40, 0, newId, measureText));
    for (const id of ['o50', 'o51', 'o52']) expect(byId<InkObject>(page(), id).rotation, id).toBe(90);
    expect(byId<InkObject>(page(), 'o52').points).toEqual([[140, 200, 0.5], [340, 200, 0.5]]);
  });

  it('cannot be given an angle while it is class ink: the lesson refuses the change', () => {
    const { doc, page } = open([{ ...standing, id: 'k1', layer: 'class', rotation: undefined } as InkObject]);
    expect(() => doc.execute(updateObject(page().id, 'k1', { rotation: 30 }))).toThrow(/class layer/);
  });

  it('flips left to right as it is seen, as one step, and twice is exactly back', () => {
    const { doc, page } = open([{ ...standing, rotation: 30 }]);
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1')).toEqual({ ...standing, points: [[300, 200, 0.5], [100, 200, 0.5]], rotation: 330 });
    run(doc, edit.flipObject(page(), byId(page(), 'o1'), 'horizontal', measureText));
    expect(byId(page(), 'o1')).toEqual({ ...standing, rotation: 30 });
  });
});
