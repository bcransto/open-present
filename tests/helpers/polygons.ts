import type { Corner, Lesson, LessonFile, PolygonObject } from '../../src/format';
import { flipPatch, regularPolygon } from '../../src/model';

/** A polygon as it is saved, in the order its fields are written. */
function polygon(id: string, z: number, points: Corner[], paint: Pick<PolygonObject, 'fill' | 'stroke' | 'strokeWidth'>, fields: Partial<PolygonObject> = {}): PolygonObject {
  return { id, type: 'polygon', layer: 'middle', z, ...paint, points, ...fields };
}

/** The corners of a polygon once it has been flipped left to right, as the Flip button leaves them. */
function flippedAcross(points: Corner[]): Corner[] {
  const drawn = polygon('none', 0, points, { fill: null, stroke: null, strokeWidth: 0 });
  return (flipPatch(drawn, 'horizontal') as { points: Corner[] }).points;
}

const BLUE = { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 };
const YELLOW = { fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2 };
const PURPLE = { fill: '#e9e2f5', stroke: '#6b3fa0', strokeWidth: 1 };
const GREEN = { fill: '#dff2e1', stroke: '#1e7b34', strokeWidth: 3 };

/**
 * A lesson of polygons, for the fixture that proves the kind still opens and
 * draws: those drawn with equal sides by a drag, from three sides to twelve,
 * and those drawn corner by corner, one with a corner that points inward and
 * one whose sides cross. Among them are one turned, one flipped beside the
 * one it is the mirror image of, one turned and then flipped, one with no
 * fill, one with no outline, one with neither, a see-through fill under a
 * thick outline, a button and the answer it shows, which starts hidden, one
 * that was dragged in class, one drawn on the class layer, one that is
 * locked, and two in a group with a rectangle. The heading is text, to show
 * which way is up.
 */
export function polygonsLessonFile(): Promise<LessonFile> {
  /** A triangle with a right angle at its bottom-left, as it was drawn. */
  const rightAngled: Corner[] = [[230, 250], [330, 370], [230, 370]];
  /** An arrowhead: its fourth corner points inward. */
  const arrowhead: Corner[] = [[400, 100], [560.5, 150.25], [400, 200.5], [450.75, 150.25]];

  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Polygons',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 200, autoWidth: true, text: 'Polygons', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },

          // Drawn by a drag: a triangle and a hexagon, each fitted to its box and standing on a side.
          polygon('o2', 1, regularPolygon(3, { left: 60, top: 100, width: 120, height: 100 }), BLUE),
          polygon('o3', 2, regularPolygon(6, { left: 220, top: 100, width: 140, height: 100 }), YELLOW),
          // Drawn corner by corner, with a corner that points inward, on the hundredths.
          polygon('o4', 3, arrowhead, PURPLE),

          // Turned thirty degrees about the middle of the box around its corners, which are as they were drawn.
          polygon('o5', 4, regularPolygon(5, { left: 70, top: 255, width: 110, height: 105 }), GREEN, { rotation: 30 }),
          // As it was drawn, and beside it the same triangle flipped left to right: only its corners say so.
          polygon('o6', 5, rightAngled, BLUE),
          polygon('o7', 6, flippedAcross(rightAngled.map(([x, y]) => [x + 130, y])), BLUE),
          // No fill: seven sides of outline alone.
          polygon('o8', 7, regularPolygon(7, { left: 490, top: 255, width: 100, height: 105 }), { fill: null, stroke: '#c0392b', strokeWidth: 3 }),

          // A button that shows its answer, which starts hidden. The button has no outline.
          polygon('o9', 8, regularPolygon(4, { left: 60, top: 430, width: 110, height: 44 }), { fill: '#0b6e8f', stroke: null, strokeWidth: 0 }, { onTap: { toggle: ['o10'] } }),
          polygon('o10', 9, regularPolygon(8, { left: 200, top: 420, width: 70, height: 70 }), YELLOW, { hidden: true }),
          // Dragged in class and turned more than half-way round: while teaching it is drawn that far off, still turned about its middle.
          polygon('o11', 10, [[310, 430], [400, 440], [380, 500], [300, 480]], PURPLE, { rotation: 200, movedInClass: [40, -15] }),
          // An arrowhead that was turned thirty degrees and then flipped: its corners mirrored, and its angle the other way round.
          polygon('o12', 11, flippedAcross([[450, 440], [580, 480], [450, 520], [490, 480]]), GREEN, { rotation: 330 }),

          // Neither fill nor outline: a faint guide while preparing, and nothing to see while teaching.
          polygon('o13', 12, regularPolygon(5, { left: 60, top: 570, width: 80, height: 76 }), { fill: null, stroke: null, strokeWidth: 0 }),
          // Twelve sides, a see-through fill and a thick outline, on Upper.
          polygon('o14', 0, regularPolygon(12, { left: 170, top: 560, width: 100, height: 100 }), { fill: '#ffd60a80', stroke: '#1c2530', strokeWidth: 6 }, { layer: 'upper' }),
          // Its sides cross: a five-pointed star drawn in one go.
          polygon('o15', 13, [[340, 560], [375, 660], [290, 598], [390, 598], [305, 660]], YELLOW),
          // Locked, on Base, under the star, whose right arm lies over it.
          polygon('o16', 0, [[350, 570], [430, 560], [450, 640], [370, 660]], BLUE, { layer: 'base', locked: true }),
          // In a group with a rectangle.
          polygon('o17', 14, regularPolygon(3, { left: 60, top: 690, width: 70, height: 60 }), GREEN, { group: 'g1' }),
          { id: 'o18', type: 'shape', shape: 'rect', layer: 'middle', z: 15, x: 150, y: 700, width: 90, height: 40, fill: '#fde2de', stroke: '#c0392b', strokeWidth: 1.5, group: 'g1' },
          polygon('o19', 16, regularPolygon(6, { left: 260, top: 690, width: 70, height: 60 }), GREEN, { group: 'g1' }),
          // Drawn in class.
          polygon('o20', 0, regularPolygon(9, { left: 470, top: 690, width: 80, height: 76 }), { fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2 }, { layer: 'class' }),
        ],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
