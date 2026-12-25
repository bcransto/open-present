import { describe, expect, it } from 'vitest';
import type { Corner, ImageObject, LessonObject, Page, PolygonObject, ShapeObject, TextObject } from '../../../src/format';
import type { Shown } from '../../../src/model';
import { LessonDocument, edit, gripInClass, hiddenOn, holdOf, movedTogetherInClass, regularPolygon } from '../../../src/model';
import { boundsOf } from '../../../src/model/kinds';
import { measureText } from '../../helpers/editing';

/**
 * What a drag while teaching promises: the spot that is held never leaves the page, and everything in what is
 * dragged that starts with its middle on the page keeps its middle on the page.
 *
 * Many lessons are made at random: objects of every kind that is dragged in class, prepared anywhere on the
 * page, over its edges or mostly off it, some hidden, some in groups. Each is dragged about as a teacher
 * drags: by a press on a spot of something that shows, which is on the page, and mostly far past an edge.
 * After every drag, the object that was pressed must take a press at that same spot of it, which must be on
 * the page; and every object that was dragged and had its middle on the page, showing or hidden, must still
 * have a place on the page where a press takes it, thirty points in if its middle began so.
 *
 * Where a press takes an object is worked out here, apart from the rule that is tested, as the page gives
 * it: inside a rectangle or a picture, inside an ellipse and not in the corners of its box, on a line, inside
 * a polygon and not in the hollows of the box around it, and for a text box where its words are. The place
 * is looked for point by point over the part of the page the object covers, with no help from the rule.
 */

const SIZE: [number, number] = [612, 792];
/** How far in from the page's edge a drag takes an object's middle, and no nearer. */
const MARGIN = 30;
const look = { layer: 'middle', fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;

type Point = [x: number, y: number];

/** A point turned back by an object's angle about the point the object is turned about, so that it can be asked of the object as if upright. */
function turnedBack(point: Point, about: Point, degrees: number): Point {
  const angle = (-degrees * Math.PI) / 180;
  const [dx, dy] = [point[0] - about[0], point[1] - about[1]];
  return [about[0] + dx * Math.cos(angle) - dy * Math.sin(angle), about[1] + dx * Math.sin(angle) + dy * Math.cos(angle)];
}

const within = ([x, y]: Point, left: number, top: number, width: number, height: number): boolean => x >= left && x <= left + width && y >= top && y <= top + height;

/** How many times a polygon's sides go round a point: nothing for a point outside it. */
function turnsRound([x, y]: Point, corners: readonly Corner[]): number {
  let turns = 0;
  corners.forEach(([x1, y1], index) => {
    const [x2, y2] = corners[(index + 1) % corners.length]!;
    const side = (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1);
    if (y1 <= y && y2 > y && side > 0) turns += 1;
    if (y1 > y && y2 <= y && side < 0) turns -= 1;
  });
  return turns;
}

/** Says whether a press at a point on the page takes the object, where it is drawn while teaching. What is measured of the object is measured once. */
function taking(object: LessonObject, page: Page): (at: Point) => boolean {
  const [dx, dy] = object.movedInClass ?? [0, 0];
  const degrees = ('rotation' in object ? (object.rotation as number | undefined) : undefined) ?? 0;
  /** The point as it is asked of the object where it was prepared, upright. */
  const upright = (at: Point, about: Point): Point => turnedBack([at[0] - dx, at[1] - dy], about, degrees);
  switch (object.type) {
    case 'shape': {
      const shape = object as ShapeObject;
      const about: Point = [shape.x, shape.y];
      if (shape.shape === 'line') {
        // On the line itself: within a point and a half of it.
        const [ex, ey] = [shape.width, shape.height];
        return (at) => {
          const point = upright(at, about);
          const along = Math.min(1, Math.max(0, ((point[0] - shape.x) * ex + (point[1] - shape.y) * ey) / (ex * ex + ey * ey || 1)));
          return Math.hypot(point[0] - (shape.x + along * ex), point[1] - (shape.y + along * ey)) <= 1.5;
        };
      }
      const [left, top] = [Math.min(shape.x, shape.x + shape.width), Math.min(shape.y, shape.y + shape.height)];
      const [width, height] = [Math.abs(shape.width), Math.abs(shape.height)];
      if (shape.shape === 'rect') return (at) => within(upright(at, about), left, top, width, height);
      return (at) => {
        const point = upright(at, about);
        return ((point[0] - (left + width / 2)) / (width / 2)) ** 2 + ((point[1] - (top + height / 2)) / (height / 2)) ** 2 <= 1;
      };
    }
    case 'image': {
      const image = object as ImageObject;
      return (at) => within(upright(at, [image.x, image.y]), image.x, image.y, image.width, image.height);
    }
    case 'polygon': {
      const { points } = object as PolygonObject;
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      return (at) => turnsRound(upright(at, middle), points) !== 0;
    }
    case 'text': {
      // Where its words are, which is the model's to say and is tested by itself: `textHold`.
      const text = object as TextObject;
      const { box } = holdOf(text, page, measureText)!;
      return (at) => within(upright(at, [text.x, text.y]), box.left, box.top, box.width, box.height);
    }
    default:
      return () => false;
  }
}

/**
 * A place on the page, so far in from its edges, where a press takes the object, or `null` if there is none.
 * A line is looked for along itself, since a point picked from a grid seldom lands on one. Anything else is
 * looked for over the part of the page it covers, on a grid fine enough to find the narrowest thing made here.
 */
function whereTaken(object: LessonObject, page: Page, margin: number): Point | null {
  const takes = taking(object, page);
  const [dx, dy] = object.movedInClass ?? [0, 0];
  // A hair is given for the sums: a place and how far it was moved, each on the hundredths, need not add up to a number that is.
  const onPage = ([x, y]: Point): boolean => x >= margin - 1e-9 && x <= SIZE[0] - margin + 1e-9 && y >= margin - 1e-9 && y <= SIZE[1] - margin + 1e-9;
  if (object.type === 'shape' && (object as ShapeObject).shape === 'line') {
    const line = object as ShapeObject;
    for (let step = 0; step <= 400; step++) {
      const at: Point = [line.x + dx + (line.width * step) / 400, line.y + dy + (line.height * step) / 400];
      if (onPage(at)) return at;
    }
    return null;
  }
  const cover = boundsOf(object, page, measureText)!;
  const from: Point = [Math.max(margin, cover.left + dx), Math.max(margin, cover.top + dy)];
  const to: Point = [Math.min(SIZE[0] - margin, cover.left + dx + cover.width), Math.min(SIZE[1] - margin, cover.top + dy + cover.height)];
  if (to[0] < from[0] || to[1] < from[1]) return null;
  // No more than three thousand points or so, and never more than four points apart: the narrowest things here are eight across.
  const apart = Math.min(4, Math.max(1, Math.sqrt(((to[0] - from[0]) * (to[1] - from[1])) / 3000)));
  for (let x = from[0]; x <= to[0]; x += apart) {
    for (let y = from[1]; y <= to[1]; y += apart) {
      if (takes([x, y])) return [x, y];
    }
  }
  // The far edges themselves, which a step can stop short of.
  for (let x = from[0]; x <= to[0]; x += apart) if (takes([x, to[1]])) return [x, to[1]];
  for (let y = from[1]; y <= to[1]; y += apart) if (takes([to[0], y])) return [to[0], y];
  return takes(to) ? to : null;
}

/**
 * A spot of an object that is on the page and takes a press, picked at random over the part of the page the
 * object covers, as a teacher's finger lands anywhere on what shows: near an edge of it as often as in its
 * middle. `null` if it has no such spot. One that few random spots land on is pressed at the first found.
 */
function spotOn(object: LessonObject, page: Page, random: () => number): Point | null {
  const first = whereTaken(object, page, 0);
  if (!first) return null;
  const takes = taking(object, page);
  const [dx, dy] = object.movedInClass ?? [0, 0];
  if (object.type === 'shape' && (object as ShapeObject).shape === 'line') {
    const line = object as ShapeObject;
    for (let attempt = 0; attempt < 40; attempt++) {
      const along = random();
      const at: Point = [line.x + dx + line.width * along, line.y + dy + line.height * along];
      if (at[0] >= 0 && at[0] <= SIZE[0] && at[1] >= 0 && at[1] <= SIZE[1]) return at;
    }
    return first;
  }
  const cover = boundsOf(object, page, measureText)!;
  const from: Point = [Math.max(0, cover.left + dx), Math.max(0, cover.top + dy)];
  const to: Point = [Math.min(SIZE[0], cover.left + dx + cover.width), Math.min(SIZE[1], cover.top + dy + cover.height)];
  for (let attempt = 0; attempt < 40; attempt++) {
    const at: Point = [from[0] + random() * (to[0] - from[0]), from[1] + random() * (to[1] - from[1])];
    if (takes(at)) return at;
  }
  return first;
}

/** Numbers that are the same every time the tests run. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/**
 * One object of some kind that is dragged in class, of some size, turned or not, prepared anywhere: mostly on
 * the page, often over an edge of it or near one, sometimes off it altogether.
 */
function anObject(id: string, z: number, random: () => number): LessonObject {
  const between = (least: number, most: number): number => Math.round((least + random() * (most - least)) * 100) / 100;
  const rotation = random() < 0.5 ? {} : { rotation: between(1, 359) };
  const kind = Math.floor(random() * 9);
  const [width, height] = [between(8, 420), between(8, 420)];
  let made: LessonObject;
  if (kind <= 1) made = { id, type: 'shape', shape: kind === 0 ? 'rect' : 'ellipse', ...look, z, x: 0, y: 0, width, height, ...rotation };
  else if (kind === 2) made = { id, type: 'shape', shape: 'line', ...look, z, x: 0, y: 0, width: random() < 0.5 ? width : -width, height: random() < 0.3 ? 0 : height };
  else if (kind === 3) made = { id, type: 'image', layer: 'middle', z, x: 0, y: 0, width, height, asset: 'assets/a.png', ...rotation };
  else if (kind <= 5) {
    const align = (['left', 'center', 'right'] as const)[Math.floor(random() * 3)]!;
    const words = ['Hi', 'Kinetic energy', 'A', 'One line\nand a second, longer line', 'Energy cannot be created or destroyed'][Math.floor(random() * 5)]!;
    made = { id, type: 'text', layer: 'middle', z, x: 0, y: 0, width: between(40, 420), text: words, fontSize: between(10, 40), bold: false, italic: false, align, color: '#1c2530', ...(random() < 0.3 ? { autoWidth: true } : {}), ...rotation };
  } else if (kind === 6) made = { id, type: 'polygon', ...look, z, points: regularPolygon(3 + Math.floor(random() * 10), { left: 0, top: 0, width, height }), ...rotation };
  else {
    // A polygon with a hollow: an L, whose box has an empty corner, or a C, whose box is empty in the middle. Its arms are a fifth of its size, and no less than 20 points.
    const [w, h] = [Math.max(width, 100), Math.max(height, 100)];
    const [a, b] = [w / 5, h / 5];
    const corners: Array<[number, number]> = kind === 7 ? [[0, 0], [a, 0], [a, h - b], [w, h - b], [w, h], [0, h]] : [[0, 0], [w, 0], [w, b], [a, b], [a, h - b], [w, h - b], [w, h], [0, h]];
    made = { id, type: 'polygon', ...look, z, points: corners.map(([x, y]): Corner => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), ...rotation };
  }
  // Put by the rectangle it covers: wholly on the page half the time, and otherwise anywhere from just off one side of it to just off the other.
  const page: Page = { id: 'p1', size: SIZE, background: null, objects: [made] };
  const cover = boundsOf(made, page, measureText)!;
  const place = (extent: number, side: number): number => (random() < 0.5 && extent < side ? between(0, side - extent) : between(-extent - 20, side + 20));
  const to: Point = [place(cover.width, SIZE[0]) - cover.left, place(cover.height, SIZE[1]) - cover.top];
  if (made.type === 'polygon') return { ...made, points: (made as PolygonObject).points.map(([x, y]): Corner => [Math.round((x + to[0]) * 100) / 100, Math.round((y + to[1]) * 100) / 100]) } as LessonObject;
  return { ...made, x: Math.round(to[0] * 100) / 100, y: Math.round(to[1] * 100) / 100 } as LessonObject;
}

/**
 * Where an object is, to tell how far a drag took it: how far it was moved in class from where it was
 * prepared, or for one drawn in class, which is moved itself, its own corner.
 */
function placeOf(object: LessonObject): [number, number] {
  if (object.layer !== 'class') return object.movedInClass ?? [0, 0];
  if (object.type === 'polygon') return [(object as PolygonObject).points[0]![0], (object as PolygonObject).points[0]![1]];
  return [(object as ShapeObject).x, (object as ShapeObject).y];
}

/** A drag: mostly far past an edge or a corner, sometimes a short one. */
function aDrag(random: () => number): Point {
  const far = (): number => (random() < 0.3 ? 0 : (random() < 0.5 ? -1 : 1) * (200 + random() * 3000));
  return random() < 0.2 ? [(random() - 0.5) * 120, (random() - 0.5) * 120] : [far(), far()];
}

describe('a drag while teaching', () => {
  it('never takes the spot that is held off the page, nor the middle of anything that began with it on the page: every kind, turned or not, prepared anywhere, hidden or showing, alone or in a group, dragged far past any edge', () => {
    const random = randomFrom(20261224);
    const counted = { drags: 0, held: 0, groups: 0, withHidden: 0, hiddenHeld: 0, middleOff: 0, pressedNearEdge: 0, drawnInClass: 0 };
    for (let lesson = 0; lesson < 400; lesson++) {
      const objects = Array.from({ length: 1 + Math.floor(random() * 4) }, (_, index) => {
        const made = anObject(`o${index + 1}`, index, random);
        // One in seven is a shape or a polygon drawn in class, on the class layer: it has no place it was prepared at, and is moved itself.
        // A text box drawn in class is left out: one that hugs its words is laid out again where it is dropped, which the rule does not answer for.
        if (made.type !== 'text' && made.type !== 'image' && random() < 1 / 7) return { ...made, id: `k${index + 1}`, layer: 'class' } as LessonObject;
        // In the lesson's one group or by itself, and hidden to begin with or not.
        return { ...made, ...(random() < 0.6 ? { group: 'g1' } : {}), ...(random() < 0.25 ? { hidden: true } : {}) } as LessonObject;
      });
      const doc = new LessonDocument({ lesson: { format: 'openpresent', formatVersion: 2, title: 'Held', pages: [{ id: 'p1', size: SIZE, background: null, objects }] }, assets: new Map() });
      const page = (): Page => doc.lesson.pages[0]!;
      const byId = (id: string): LessonObject => page().objects.find((object) => object.id === id)!;
      const on = (at: readonly [number, number], margin: number): boolean => at[0] >= margin && at[0] <= SIZE[0] - margin && at[1] >= margin && at[1] <= SIZE[1] - margin;
      let shown: Shown = new Map();

      for (let drag = 0; drag < 4; drag++) {
        // As a tap might have done: one object is shown or hidden.
        if (random() < 0.3) {
          const flipped = objects[Math.floor(random() * objects.length)]!;
          shown = new Map(shown).set(flipped.id, hiddenOn(page(), shown).has(flipped.id));
        }
        const hidden = hiddenOn(page(), shown);
        // A drag begins with a press on a spot of something that shows, which is on the page.
        const pressed = byId(objects[Math.floor(random() * objects.length)]!.id);
        const spot = hidden.has(pressed.id) ? null : spotOn(pressed, page(), random);
        if (!spot) continue;
        const dragged = movedTogetherInClass(page(), pressed).map((object) => object.id);

        // What the rule answers for besides: whatever is dragged with its middle on the page, showing or hidden. Thirty points in, it stays so.
        const middles = dragged.map((id) => ({ id, grip: gripInClass(byId(id), page(), measureText)! }));
        const held = middles.filter((each) => on(each.grip, 0)).map((each) => each.id);
        const deep = middles.filter((each) => on(each.grip, MARGIN)).map((each) => each.id);
        // An object's middle is a point of it, so one whose middle is on the page can be picked up there to begin with.
        for (const id of held) expect(whereTaken(byId(id), page(), 0), `${JSON.stringify(byId(id))} before it is dragged`).not.toBeNull();

        const [dx, dy] = aDrag(random);
        const told = `${dragged.join(', ')} pressed at ${spot.join(', ')} on ${pressed.id} and dragged by ${dx}, ${dy}, in ${JSON.stringify(page().objects)}`;
        const places = (): Array<[number, number]> => dragged.map((id) => placeOf(byId(id)));
        const before = places();
        const command = edit.moveInClass(page(), dragged, dx, dy, measureText, spot);
        if (command) doc.execute(command);
        // Pushed as far as it will go the same way, and then again: the second push moves nothing.
        const push: Point = [Math.sign(dx) * 5000, Math.sign(dy) * 5000];
        const gone = (): Point => [places()[0]![0] - before[0]![0], places()[0]![1] - before[0]![1]];
        const pushedFrom: Point = [spot[0] + gone()[0], spot[1] + gone()[1]];
        const pushed = edit.moveInClass(page(), dragged, push[0], push[1], measureText, pushedFrom);
        if (pushed) doc.execute(pushed);
        const now: Point = [spot[0] + gone()[0], spot[1] + gone()[1]];
        expect(edit.moveInClass(page(), dragged, push[0], push[1], measureText, now), `pushed a second time: ${told}`).toBeNull();

        // The spot that was held is on the page, no nearer an edge than thirty points or than it began, and the object that was pressed takes a press there.
        for (const axis of [0, 1] as const) {
          expect(now[axis], `the spot, ${now.join(', ')}: ${told}`).toBeGreaterThanOrEqual(Math.min(spot[axis], MARGIN) - 1e-9);
          expect(now[axis], `the spot, ${now.join(', ')}: ${told}`).toBeLessThanOrEqual(Math.max(spot[axis], SIZE[axis] - MARGIN) + 1e-9);
        }
        // A hair is given for the sums, since the spot can be on the very edge of what was pressed.
        const takes = taking(byId(pressed.id), page());
        const hair = 1e-6;
        const there = [[0, 0], [hair, 0], [-hair, 0], [0, hair], [0, -hair], [hair, hair], [-hair, -hair], [hair, -hair], [-hair, hair]].some(([x, y]) => takes([now[0] + x!, now[1] + y!]));
        expect(there, `a press at the spot, ${now.join(', ')}: ${told}`).toBe(true);

        for (const id of held) expect(whereTaken(byId(id), page(), 0), `${id} of ${told}`).not.toBeNull();
        for (const id of deep) expect(whereTaken(byId(id), page(), MARGIN), `${id}, thirty points in, of ${told}`).not.toBeNull();
        // What is dragged together keeps its shape: each has gone as far as the rest.
        const each = places().map(([x, y], index) => [Math.round((x - before[index]![0]) * 100), Math.round((y - before[index]![1]) * 100)].join());
        expect(new Set(each).size, `how far each went, ${each.join(' | ')}: ${told}`).toBe(1);

        counted.drags += 1;
        counted.held += held.length;
        if (dragged.length > 1) counted.groups += 1;
        if (dragged.some((id) => hidden.has(id))) counted.withHidden += 1;
        if (held.some((id) => hidden.has(id))) counted.hiddenHeld += 1;
        if (!held.includes(pressed.id)) counted.middleOff += 1;
        if (!on(spot, MARGIN)) counted.pressedNearEdge += 1;
        if (pressed.layer === 'class') counted.drawnInClass += 1;
      }
    }
    // Enough of each case was met for the test to mean what it says.
    expect(counted.drags).toBeGreaterThan(600);
    expect(counted.held).toBeGreaterThan(800);
    expect(counted.groups).toBeGreaterThan(200);
    expect(counted.withHidden).toBeGreaterThan(60);
    expect(counted.hiddenHeld).toBeGreaterThan(40);
    // Pressed on something whose own middle is off the page, which only the spot holds.
    expect(counted.middleOff).toBeGreaterThan(40);
    expect(counted.pressedNearEdge).toBeGreaterThan(40);
    expect(counted.drawnInClass).toBeGreaterThan(40);
  });
});
