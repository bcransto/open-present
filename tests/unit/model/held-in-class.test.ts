import { describe, expect, it } from 'vitest';
import type { Corner, ImageObject, LessonObject, Page, PolygonObject, ShapeObject, TextObject } from '../../../src/format';
import { LessonDocument, edit, holdOf, regularPolygon } from '../../../src/model';
import { boundsOf } from '../../../src/model/kinds';
import { measureText } from '../../helpers/editing';

/**
 * What a drag while teaching is for: whatever it leaves on the page can be picked up there again. Many
 * objects of every kind that is dragged in class, alone and several together, are dragged about at random,
 * far past every edge, and after each drag every one of them must have a place on the page, thirty points in
 * from its edges, where a press takes it.
 *
 * Where a press takes an object is worked out here, apart from the rule that is tested, as the page gives
 * it: inside a rectangle or a picture, inside an ellipse and not in the corners of its box, on a line, inside
 * a polygon and not in the hollows of the box around it, and for a text box where its words are. The place
 * is looked for on a grid of points two apart, with no help from the rule.
 */

const SIZE: [number, number] = [612, 792];
/** How far in from the page's edge a press must be able to land. */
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

/** True if a press at a point on the page takes the object, where it is drawn while teaching. */
function pressTakes(object: LessonObject, page: Page, at: Point): boolean {
  const [dx, dy] = object.movedInClass ?? [0, 0];
  const prepared: Point = [at[0] - dx, at[1] - dy];
  const degrees = ('rotation' in object ? (object.rotation as number | undefined) : undefined) ?? 0;
  switch (object.type) {
    case 'shape': {
      const shape = object as ShapeObject;
      const point = turnedBack(prepared, [shape.x, shape.y], degrees);
      if (shape.shape === 'line') {
        // On the line itself: within a point and a half of it, which is as near as the grid comes.
        const [ex, ey] = [shape.width, shape.height];
        const along = Math.min(1, Math.max(0, ((point[0] - shape.x) * ex + (point[1] - shape.y) * ey) / (ex * ex + ey * ey || 1)));
        return Math.hypot(point[0] - (shape.x + along * ex), point[1] - (shape.y + along * ey)) <= 1.5;
      }
      const [left, top] = [Math.min(shape.x, shape.x + shape.width), Math.min(shape.y, shape.y + shape.height)];
      const [width, height] = [Math.abs(shape.width), Math.abs(shape.height)];
      if (shape.shape === 'rect') return within(point, left, top, width, height);
      return ((point[0] - (left + width / 2)) / (width / 2)) ** 2 + ((point[1] - (top + height / 2)) / (height / 2)) ** 2 <= 1;
    }
    case 'image': {
      const image = object as ImageObject;
      return within(turnedBack(prepared, [image.x, image.y], degrees), image.x, image.y, image.width, image.height);
    }
    case 'polygon': {
      const { points } = object as PolygonObject;
      const xs = points.map(([x]) => x);
      const ys = points.map(([, y]) => y);
      const middle: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
      return turnsRound(turnedBack(prepared, middle, degrees), points) !== 0;
    }
    case 'text': {
      // Where its words are, which is the model's to say and is tested by itself: `textHold`.
      const text = object as TextObject;
      const { box } = holdOf(text, page, measureText)!;
      return within(turnedBack(prepared, [text.x, text.y], degrees), box.left, box.top, box.width, box.height);
    }
    default:
      return false;
  }
}

/** A place on the page, thirty points in from its edges, where a press takes the object, or `null` if there is none. */
function whereTaken(object: LessonObject, page: Page): Point | null {
  const cover = boundsOf(object, page, measureText)!;
  const [dx, dy] = object.movedInClass ?? [0, 0];
  // Over the rectangle it covers and two points round it, since a level line covers a rectangle of no height.
  const from: Point = [Math.max(MARGIN, cover.left + dx - 2), Math.max(MARGIN, cover.top + dy - 2)];
  const to: Point = [Math.min(SIZE[0] - MARGIN, cover.left + dx + cover.width + 2), Math.min(SIZE[1] - MARGIN, cover.top + dy + cover.height + 2)];
  for (let x = Math.ceil(from[0] / 2) * 2; x <= to[0]; x += 2) {
    for (let y = Math.ceil(from[1] / 2) * 2; y <= to[1]; y += 2) {
      if (pressTakes(object, page, [x, y])) return [x, y];
    }
  }
  return null;
}

/** Numbers that are the same every time the tests run. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** One object of some kind that is dragged in class, of some size, turned or not, put on the page clear of its edges. `null` if it came out too big for that. */
function anObject(id: string, z: number, random: () => number): LessonObject | null {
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
  // Moved to somewhere wholly on the page and thirty points in from its edges, by the rectangle it covers: so it can be picked up there to begin with.
  const page: Page = { id: 'p1', size: SIZE, background: null, objects: [made] };
  const cover = boundsOf(made, page, measureText)!;
  if (cover.width > SIZE[0] - 2 * MARGIN || cover.height > SIZE[1] - 2 * MARGIN) return null;
  const to: Point = [between(MARGIN, SIZE[0] - MARGIN - cover.width) - cover.left, between(MARGIN, SIZE[1] - MARGIN - cover.height) - cover.top];
  if (made.type === 'polygon') return { ...made, points: (made as PolygonObject).points.map(([x, y]): Corner => [Math.round((x + to[0]) * 100) / 100, Math.round((y + to[1]) * 100) / 100]) } as LessonObject;
  return { ...made, x: Math.round(to[0] * 100) / 100, y: Math.round(to[1] * 100) / 100 } as LessonObject;
}

/** A drag: mostly far past an edge or a corner, sometimes a short one. */
function aDrag(random: () => number): Point {
  const far = (): number => (random() < 0.3 ? 0 : (random() < 0.5 ? -1 : 1) * (200 + random() * 3000));
  return random() < 0.2 ? [(random() - 0.5) * 120, (random() - 0.5) * 120] : [far(), far()];
}

describe('whatever a drag while teaching leaves on the page', () => {
  it('can be picked up there, thirty points in from the page’s edges: every kind, turned or not, alone or together, dragged far past any edge', () => {
    const random = randomFrom(20261224);
    let checked = 0;
    for (let lesson = 0; lesson < 400; lesson++) {
      const objects = Array.from({ length: 1 + Math.floor(random() * 3) }, (_, index) => anObject(`o${index + 1}`, index, random)).filter((each): each is LessonObject => each !== null);
      if (objects.length === 0) continue;
      const doc = new LessonDocument({ lesson: { format: 'openpresent', formatVersion: 2, title: 'Held', pages: [{ id: 'p1', size: SIZE, background: null, objects }] }, assets: new Map() });
      const page = (): Page => doc.lesson.pages[0]!;
      const ids = objects.map((object) => object.id);
      // Each of them is on the page and clear of its edges to begin with, so each can be picked up before anything is dragged.
      for (const object of page().objects) expect(whereTaken(object, page()), `${JSON.stringify(object)} as prepared`).not.toBeNull();

      for (let drag = 0; drag < 4; drag++) {
        const [dx, dy] = aDrag(random);
        // All of them together, or one of them by itself.
        const dragged = random() < 0.5 ? ids : [ids[Math.floor(random() * ids.length)]!];
        const command = edit.moveInClass(page(), dragged, dx, dy, measureText);
        if (command) doc.execute(command);
        for (const object of page().objects) {
          expect(whereTaken(object, page()), `${JSON.stringify(object)} after ${dragged.join(', ')} was dragged by ${dx}, ${dy}`).not.toBeNull();
          checked += 1;
        }
        // Pushed as far as it will go that way, it is still picked up, and pushed again it goes no further.
        const push: Point = [Math.sign(dx) * 5000, Math.sign(dy) * 5000];
        const pushed = edit.moveInClass(page(), dragged, push[0], push[1], measureText);
        if (pushed) doc.execute(pushed);
        for (const object of page().objects) expect(whereTaken(object, page()), `${JSON.stringify(object)} after ${dragged.join(', ')} was pushed by ${push.join(', ')}`).not.toBeNull();
        expect(edit.moveInClass(page(), dragged, push[0], push[1], measureText), `${dragged.join(', ')} pushed by ${push.join(', ')} a second time`).toBeNull();
      }
    }
    expect(checked).toBeGreaterThan(2500);
  });
});
