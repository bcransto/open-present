import { describe, expect, it } from 'vitest';
import type { InkObject, LessonObject, Page, ShapeObject, TextObject } from '../../../src/format';
import { angleOf, canBeFlipped, middleOf, flipPatch, turnDragged, turnHandleOf, turnPatch } from '../../../src/model';
import { turnedAbout } from '../../../src/model/geometry';
import { measureText } from '../../helpers/editing';

/**
 * Turning and flipping, worked out with no screen: the angle an object shows,
 * the change that turns it about its middle, the change that flips it, and
 * where the handle it is turned by is. A stroke of ink saves an angle and
 * keeps its points. A line saves nothing and has its two ends moved.
 */

const look = { layer: 'middle', z: 0, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
/** 200 by 100 from (200, 300): its middle is (300, 350). */
const rect: ShapeObject = { id: 'o1', type: 'shape', shape: 'rect', ...look, x: 200, y: 300, width: 200, height: 100 };
const ellipse: ShapeObject = { ...rect, id: 'o2', shape: 'ellipse' };
/** From (100, 500) level to (300, 500): its middle is (200, 500). */
const line: ShapeObject = { id: 'o3', type: 'shape', shape: 'line', ...look, x: 100, y: 500, width: 200, height: 0 };
/** Ten letters: 100 by 25 from (100, 600), middle (150, 612.5). */
const text: TextObject = { id: 'o4', type: 'text', layer: 'middle', z: 1, x: 100, y: 600, width: 100, text: 'Ten digits', fontSize: 20, bold: false, italic: false, align: 'left', color: '#1c2530' };
/** A Z of four points, from (100, 700) to (200, 740). They average (150, 720). Pressed harder at one corner. */
const ink: InkObject = { id: 'o5', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: [[100, 700, 0.3], [200, 700, 0.9], [100, 740, 0.5], [200, 740, 0.5]] };
const star = { id: 'o99', type: 'star', layer: 'middle', z: 9 } as LessonObject;

const page: Page = { id: 'p1', size: [612, 792], background: null, objects: [rect, ellipse, line, text, ink, star] };

const turn = (object: LessonObject, degrees: number) => turnPatch(object, degrees, page, measureText);
const turned = <T extends LessonObject>(object: T, degrees: number): T => ({ ...object, ...turn(object, degrees) }) as T;
const middle = (object: LessonObject) => middleOf(object, page, measureText)!;

describe('the angle an object shows', () => {
  it('is its saved angle for a text box, a rectangle or an ellipse, and 0 with none', () => {
    expect([rect, ellipse, text].map(angleOf)).toEqual([0, 0, 0]);
    expect(angleOf({ ...rect, rotation: 30 })).toBe(30);
    expect(angleOf({ ...text, rotation: 347.5 })).toBe(347.5);
  });

  it('is the way a line runs from its start to its end, clockwise from pointing right', () => {
    expect(angleOf(line)).toBe(0);
    expect(angleOf({ ...line, width: 0, height: 50 })).toBe(90);
    expect(angleOf({ ...line, width: -50, height: 0 })).toBe(180);
    expect(angleOf({ ...line, width: 50, height: -50 })).toBe(315);
    // Ends that are together point nowhere.
    expect(angleOf({ ...line, width: 0, height: 0 })).toBe(0);
  });

  it('is the saved angle of a stroke of ink too, and nothing for a kind from a newer build', () => {
    expect(angleOf(ink)).toBe(0);
    expect(angleOf({ ...ink, rotation: 212.5 })).toBe(212.5);
    expect(angleOf(star)).toBeNull();
  });
});

describe('the middle an object turns about', () => {
  it('is the middle of its box, and half-way along a line', () => {
    expect(middle(rect)).toEqual([300, 350]);
    expect(middle(line)).toEqual([200, 500]);
    expect(middle(text)).toEqual([150, 612.5]);
    // The middle of the box around a stroke's points, wherever most of them are.
    expect(middle(ink)).toEqual([150, 720]);
    expect(middle({ ...ink, points: [[100, 700, 0.5], [100, 740, 0.5], [200, 740, 0.5]] })).toEqual([150, 720]);
    expect(middleOf(star, page, measureText)).toBeNull();
  });

  it('stays where it is when the object is turned', () => {
    for (const object of [rect, ellipse, text, line]) {
      const [x, y] = middle(turned(object, 37));
      expect(Math.abs(x - middle(object)[0]), object.id).toBeLessThanOrEqual(0.01);
      expect(Math.abs(y - middle(object)[1]), object.id).toBeLessThanOrEqual(0.01);
    }
    // A stroke's middle is where its points say, which a turn does not touch: it does not move at all.
    for (const degrees of [37, 90, 201.25]) expect(middle(turned(ink, degrees))).toEqual(middle(ink));
  });
});

describe('turning a text box, a rectangle or an ellipse', () => {
  it('saves the angle and the corner that keeps its middle where it is', () => {
    // A quarter turn about (300, 350) takes the corner (200, 300) to (350, 250).
    expect(turn(rect, 90)).toEqual({ x: 350, y: 250, rotation: 90 });
    expect(turn(ellipse, 180)).toEqual({ x: 400, y: 400, rotation: 180 });
    expect(turn(text, 90)).toEqual({ x: 162.5, y: 562.5, rotation: 90 });
  });

  it('leaves its size alone', () => {
    expect(turn(rect, 33)).not.toHaveProperty('width');
    expect(turn(rect, 33)).not.toHaveProperty('height');
  });

  it('adds to the angle it has, and keeps it from 0 up to 360', () => {
    expect(turn({ ...rect, rotation: 350 }, 20)!).toMatchObject({ rotation: 10 });
    expect(turn({ ...rect, rotation: 10 }, -20)!).toMatchObject({ rotation: 350 });
    expect(turn(rect, 725)!).toMatchObject({ rotation: 5 });
  });

  it('takes the amount to a hundredth of a degree, and saves the corner to a hundredth of a point', () => {
    expect(turn(rect, 12.3456)).toEqual({ x: 213.01, y: 279.77, rotation: 12.35 });
    // So the turn can be made again from the angle that was saved.
    expect(turn(rect, 12.35)).toEqual(turn(rect, 12.3456));
    expect(turn(ink, 12.35)).toEqual(turn(ink, 12.3456));
    expect(turn(rect, 0.004)).toBeNull();
  });

  it('carries no angle at all once it is upright again', () => {
    const patch = turn({ ...rect, rotation: 90, x: 350, y: 250 }, -90)!;
    expect(patch).toEqual({ x: 200, y: 300, rotation: undefined });
    expect(Object.keys(patch)).toContain('rotation');
  });

  it('comes back to where it began after a turn there and back, to a hundredth of a point', () => {
    for (const degrees of [1, 17.3, 45, 123.45, 271]) {
      const back = turned(turned(rect, degrees), -degrees);
      expect(back.rotation).toBeUndefined();
      expect(Math.abs(back.x - rect.x)).toBeLessThanOrEqual(0.011);
      expect(Math.abs(back.y - rect.y)).toBeLessThanOrEqual(0.011);
    }
  });

  it('is nothing for no turn, and for a kind from a newer build', () => {
    expect(turn(rect, 0)).toBeNull();
    expect(turn(rect, 360)).toBeNull();
    expect(turn(star, 30)).toBeNull();
  });
});

describe('turning a line', () => {
  it('moves both ends about its middle, and saves no angle', () => {
    // Level from (100, 500) to (300, 500): a quarter turn stands it up through (200, 500).
    expect(turn(line, 90)).toEqual({ x: 200, y: 400, width: 0, height: 200 });
    expect(turn(line, 180)).toEqual({ x: 300, y: 500, width: -200, height: 0 });
    expect(turn(line, 45)).toEqual({ x: 129.29, y: 429.29, width: 141.42, height: 141.42 });
  });

  it('then shows the angle it was turned to', () => {
    expect(angleOf(turned(line, 90))).toBe(90);
    expect(angleOf(turned(line, 30))).toBeCloseTo(30, 1);
  });

  it('is left at the angle it showed and the amount, so a line turned back by the angle it shows is exactly level', () => {
    // It runs a point down in 200 across, and shows 0.29 degrees.
    const nearlyLevel: ShapeObject = { ...line, height: 1 };
    expect(angleOf(nearlyLevel)).toBe(0.29);
    expect(turned(nearlyLevel, -0.29)).toMatchObject({ height: 0 });
    expect(angleOf(turned(nearlyLevel, -0.29))).toBe(0);
    // And turned on to a quarter turn, it stands exactly upright.
    expect(turned(nearlyLevel, 89.71)).toMatchObject({ width: 0 });
    // Its middle is half-way between two hundredths down the page, where one end could round up and the other down.
    const between: ShapeObject = { ...line, y: 500, height: 0.33 };
    expect(turned(between, -angleOf(between)!)).toMatchObject({ height: 0 });
  });

  it('is exactly as long after a quarter turn, where across and down only change places', () => {
    const odd: ShapeObject = { ...line, x: 100.03, y: 499.97, width: 199.99, height: -33.31 };
    expect(turned(odd, 90)).toMatchObject({ width: 33.31, height: 199.99 });
    expect(turned(odd, -90)).toMatchObject({ width: -33.31, height: -199.99 });
    expect(turned(odd, 180)).toMatchObject({ width: -199.99, height: 33.31 });
  });

  /*
   * A quarter turn is about the line's middle put on the hundredths, and a
   * middle half-way between two of them can be put on either. So the turn
   * back, or the fourth of four, may be about a point a hundredth off the
   * first: the line is as long as it was, and may be a hundredth from where
   * it began. This holds it to that, over a few thousand lines.
   */
  it('is within a hundredth of a point of where it began after four quarter turns, or one there and back', () => {
    let seed = 2468;
    const random = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const hundredth = (from: number, to: number): number => Math.round((from + random() * (to - from)) * 100) / 100;
    const ends = (each: ShapeObject): number[] => [each.x, each.y, each.x + each.width, each.y + each.height];
    const furthest = (a: ShapeObject, b: ShapeObject): number => Math.max(...ends(a).map((value, index) => Math.abs(value - ends(b)[index]!)));
    for (let each = 0; each < 3000; each++) {
      const odd: ShapeObject = { ...line, x: hundredth(150, 450), y: hundredth(200, 550), width: hundredth(-150, 150), height: hundredth(-150, 150) };
      let round = odd;
      for (let quarter = 0; quarter < 4; quarter++) round = turned(round, 90);
      const what = JSON.stringify([odd.x, odd.y, odd.width, odd.height]);
      expect(furthest(round, odd), what).toBeLessThan(0.0101);
      expect(furthest(turned(turned(odd, 90), -90), odd), what).toBeLessThan(0.0101);
      // Exactly as long, to the last hundredth across and down.
      expect([Math.abs(round.width), Math.abs(round.height)], what).toEqual([Math.abs(odd.width), Math.abs(odd.height)]);
    }
  });

  /*
   * Any other turn rounds each end to a hundredth of a point once. A drag of
   * the handle is one turn however far it goes, but turns made one after
   * another add up. This is the measure of it, for the smallest sort of turn.
   */
  it('is within three hundredths of a point after a turn there and back, and half a point after 360 turns of one degree', () => {
    const ends = (each: ShapeObject): number[] => [each.x, each.y, each.x + each.width, each.y + each.height];
    const furthest = (a: ShapeObject, b: ShapeObject): number => Math.max(...ends(a).map((value, index) => Math.abs(value - ends(b)[index]!)));
    for (const degrees of [1, 17.3, 45, 123.45, 271]) {
      expect(furthest(turned(turned(line, degrees), -degrees), line), String(degrees)).toBeLessThanOrEqual(0.03);
    }
    let now = line;
    for (let step = 0; step < 360; step++) now = turned(now, 1);
    expect(furthest(now, line)).toBeLessThan(0.5);
    // It is as long as it was, to a twentieth of a point.
    expect(Math.abs(Math.hypot(now.width, now.height) - 200)).toBeLessThan(0.05);
  });
});

describe('turning a stroke of ink', () => {
  it('saves the angle and nothing else: its points are left exactly as they were drawn', () => {
    expect(turn(ink, 90)).toEqual({ rotation: 90 });
    expect(turn(ink, 12.3456)).toEqual({ rotation: 12.35 });
    expect(turn({ ...ink, rotation: 350 }, 20)).toEqual({ rotation: 10 });
    expect(turn(ink, 30)).not.toHaveProperty('points');
  });

  it('carries no angle at all once it is upright again', () => {
    const patch = turn({ ...ink, rotation: 90 }, -90)!;
    expect(patch).toEqual({ rotation: undefined });
    expect(Object.keys(patch)).toEqual(['rotation']);
  });

  it('cannot wear: however many times it is turned, its points are the very ones it began with', () => {
    let stroke = ink;
    for (let step = 0; step < 360; step++) stroke = turned(stroke, 7.31);
    expect(stroke.points).toBe(ink.points);
    // 360 turns of 7.31 degrees is 2631.6, which is 111.6 past seven times round.
    expect(stroke.rotation).toBe(111.6);
  });
});


describe('flipping', () => {
  it('is for lines and ink, and not for a text box, a rectangle or an ellipse', () => {
    expect([line, ink].map(canBeFlipped)).toEqual([true, true]);
    expect([text, rect, ellipse, star].map(canBeFlipped)).toEqual([false, false, false, false]);
    for (const object of [text, rect, ellipse, star]) expect(flipPatch(object, 'horizontal')).toBeNull();
  });

  /** From (100, 500) up and across to (300, 400). */
  const slanted: ShapeObject = { ...line, height: -100 };

  it('mirrors a line left to right or top to bottom within the box it covers', () => {
    expect(flipPatch(slanted, 'horizontal')).toEqual({ x: 300, width: -200 });
    expect(flipPatch(slanted, 'vertical')).toEqual({ y: 400, height: 100 });
  });

  it('mirrors every point of a stroke that is not turned, and leaves the pressure alone', () => {
    expect(flipPatch(ink, 'horizontal')).toEqual({ points: [[200, 700, 0.3], [100, 700, 0.9], [200, 740, 0.5], [100, 740, 0.5]] });
    expect(flipPatch(ink, 'vertical')).toEqual({ points: [[100, 740, 0.3], [200, 740, 0.9], [100, 700, 0.5], [200, 700, 0.5]] });
  });

  it('flips a turned stroke as it is seen on the page: its points are mirrored and its angle is turned the other way', () => {
    const tilted: InkObject = { ...ink, rotation: 30 };
    expect(flipPatch(tilted, 'horizontal')).toEqual({ points: [[200, 700, 0.3], [100, 700, 0.9], [200, 740, 0.5], [100, 740, 0.5]], rotation: 330 });
    expect(flipPatch(tilted, 'vertical')).toEqual({ points: [[100, 740, 0.3], [200, 740, 0.9], [100, 700, 0.5], [200, 700, 0.5]], rotation: 330 });

    // Where each point is drawn afterwards is the mirror image, across the stroke's middle, of where it was drawn before.
    const drawn = (each: InkObject): number[][] =>
      each.points.map(([x, y]) => turnedAbout([x, y], middle(each), each.rotation ?? 0).map((value) => Math.round(value * 1000) / 1000 + 0));
    const flipped = { ...tilted, ...flipPatch(tilted, 'horizontal') } as InkObject;
    expect(drawn(flipped)).toEqual(drawn(tilted).map(([x, y]) => [Math.round((300 - x!) * 1000) / 1000, y]));
    // And its middle has not moved.
    expect(middle(flipped)).toEqual(middle(tilted));
  });

  it('gives back the very same line or stroke when done twice', () => {
    const odd: InkObject = { ...ink, points: [[100.01, 700.07, 0.3], [133.33, 741.19, 0.9], [200.02, 739.99, 0.5]] };
    for (const across of ['horizontal', 'vertical'] as const) {
      for (const object of [slanted, odd, { ...odd, rotation: 123.45 }, { ...slanted, x: 100.03, width: 199.99 }]) {
        const once = { ...object, ...flipPatch(object, across) } as LessonObject;
        expect({ ...once, ...flipPatch(once, across) }).toEqual(object);
      }
    }
  });
});

describe('how far a drag of the turning handle turns an object', () => {
  const drag = (object: LessonObject, from: [number, number], to: [number, number], inSteps = false) =>
    turnDragged(object, from, to, inSteps, page, measureText);

  it('is the angle the pointer has gone round the middle', () => {
    // From straight above the middle of the rectangle, (300, 350), to straight right of it.
    expect(drag(rect, [300, 250], [450, 350])).toBeCloseTo(90, 10);
    expect(drag(rect, [300, 250], [300, 500])).toBeCloseTo(180, 10);
    expect(drag(rect, [300, 250], [200, 350])).toBeCloseTo(-90, 10);
    expect(drag(rect, [300, 250], [300, 100])).toBe(0);
  });

  it('is to a multiple of 15 degrees with Shift, for an object that shows an angle', () => {
    // 40 degrees round would leave it at 40: the nearest step is 45.
    const to: [number, number] = [300 + 100 * Math.sin((40 * Math.PI) / 180), 350 - 100 * Math.cos((40 * Math.PI) / 180)];
    expect(drag(rect, [300, 250], to)).toBeCloseTo(40, 8);
    expect(drag(rect, [300, 250], to, true)).toBeCloseTo(45, 8);
    // One already at 10 degrees ends at 45 too, so it turns by 35.
    expect(drag({ ...rect, rotation: 10 }, [300, 250], to, true)).toBeCloseTo(35, 8);
  });

  it('leaves a line exactly on the step with Shift: one nearly level ends level', () => {
    const nearlyLevel: ShapeObject = { ...line, height: 1 };
    // Its middle is (200, 500.5). The pointer goes a degree or so round it, and the nearest step is level.
    const amount = drag(nearlyLevel, [200, 480], [200.5, 480], true);
    expect(amount).toBeCloseTo(-0.29, 8);
    expect(turned(nearlyLevel, amount)).toMatchObject({ height: 0 });
    // Nearly a quarter of the way round, the nearest step is upright.
    expect(turned(nearlyLevel, drag(nearlyLevel, [200, 480], [221, 500], true))).toMatchObject({ width: 0 });
  });

  it('is to a multiple of 15 degrees with Shift for ink too, which has an angle of its own', () => {
    const to: [number, number] = [150 + 50 * Math.sin((40 * Math.PI) / 180), 720 - 50 * Math.cos((40 * Math.PI) / 180)];
    expect(drag(ink, [150, 670], to, true)).toBeCloseTo(45, 8);
    expect(drag({ ...ink, rotation: 10 }, [150, 670], to, true)).toBeCloseTo(35, 8);
  });

  it('is nothing with the pointer on the very middle, where there is no direction', () => {
    expect(drag(rect, [300, 250], [300, 350])).toBe(0);
  });
});

describe('the handle an object is turned by', () => {
  const handle = (object: LessonObject, reach = 24) => turnHandleOf(object, page, measureText, reach);

  it('is above the middle of its top edge, as far off as asked', () => {
    expect(handle(rect)).toEqual([300, 276]);
    expect(handle(line)).toEqual([200, 476]);
    expect(handle(text, 10)).toEqual([150, 590]);
    // Ink's box is its points with half its width all round.
    expect(handle(ink)).toEqual([150, 674]);
  });

  it('stands off the middle of a line at right angles to it, and goes round as the line is turned', () => {
    // Level, running right: straight above its middle, (200, 500).
    expect(handle(line)).toEqual([200, 476]);
    // Turned a quarter turn, it runs down the page, and the handle has gone round to its right.
    expect(handle(turned(line, 90))).toEqual([224, 500]);
    // Half a turn: it runs left, and the handle is below it. It stays where it is left.
    expect(handle(turned(line, 180))).toEqual([200, 524]);
    expect(handle(turned(line, 270))).toEqual([176, 500]);
    // On a slant of 3 across to 4 down, it is 24 points off along 4 across and 3 up.
    expect(handle({ ...line, width: 120, height: 160 })).toEqual([179.2, 565.6]);
  });

  it('is on the other side of a line when the first side is off the page, and above one with no length', () => {
    expect(handle({ ...line, y: 10 })).toEqual([200, 34]);
    expect(handle({ ...line, width: 0, height: 0 })).toEqual([100, 476]);
  });

  it('turns with a turned stroke of ink, off the top of its box about its middle', () => {
    // Its box is 104 by 44 about (150, 720). A quarter turn puts its top edge down its right side.
    expect(handle({ ...ink, rotation: 90 })).toEqual([196, 720]);
  });

  it('turns with a turned object, staying off the same edge of its own box', () => {
    // A quarter turn about its corner at (200, 300): its top edge now runs down from there, and above it is to the right.
    expect(handle({ ...rect, rotation: 90 })).toEqual([224, 400]);
    expect(handle({ ...rect, rotation: 180 })).toEqual([100, 324]);
  });

  it('is below the bottom edge instead when above the top is off the page', () => {
    expect(handle({ ...rect, y: 10 })).toEqual([300, 134]);
    // And stays above when both are off the page, so that it is somewhere.
    const tall: Page = { ...page, size: [612, 120] };
    expect(turnHandleOf({ ...rect, y: 10 }, tall, measureText, 24)).toEqual([300, -14]);
  });

  it('is nowhere for a kind from a newer build', () => {
    expect(handle(star)).toBeNull();
  });
});
