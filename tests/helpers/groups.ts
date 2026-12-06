import type { InkPoint, Lesson, LessonFile } from '../../src/format';

/** A shallow wave of ink under a box, from a point, as a pen would underline it. */
const underline = (fromX: number, y: number): InkPoint[] => [
  [fromX, y, 0.4],
  [fromX + 35, y + 5, 0.6],
  [fromX + 70, y, 0.7],
  [fromX + 105, y + 5, 0.6],
  [fromX + 140, y, 0.4],
];

/**
 * A lesson of grouped objects, for the fixture that proves a saved group
 * still opens. A group is an id that its members share, and draws nothing of
 * its own, so the page looks as it would without one: what the fixture holds
 * is the field.
 *
 *   g1  a box `o2`, its words `o3` and a stroke of ink under it `o4`, which
 *       is on Upper while the other two are on Middle
 *   g2  an ellipse `o5`, a line on Base `o6`, and a box that is locked `o7`
 *   g3  a copy of g1, as pasting it makes one: `o8`, `o9` and `o10`. Its box
 *       and words were dragged in class, which leaves ink where it is.
 *   g4  a box `o11` that is the only one with its group, as a copy of the app
 *       from before groups leaves one when it deletes the others. It is in
 *       no group.
 *
 * The heading `o1` is in none.
 */
export function groupsLessonFile(): Promise<LessonFile> {
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Groups',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 120, autoWidth: true, text: 'Groups', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },
          // A box, its words and a stroke under it, on two layers.
          { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 100, y: 120, width: 160, height: 80, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2, group: 'g1' },
          { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 120, y: 140, width: 80, autoWidth: true, text: 'A label', ...words, group: 'g1' },
          { id: 'o4', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: underline(110, 215), group: 'g1' },
          // An ellipse, a line on the layer below, and a member that is locked.
          { id: 'o5', type: 'shape', shape: 'ellipse', layer: 'middle', z: 3, x: 100, y: 320, width: 120, height: 70, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 3, group: 'g2' },
          { id: 'o6', type: 'shape', shape: 'line', layer: 'base', z: 0, x: 240, y: 330, width: 100, height: 50, fill: null, stroke: '#6b3fa0', strokeWidth: 2, group: 'g2' },
          { id: 'o7', type: 'shape', shape: 'rect', layer: 'middle', z: 4, x: 360, y: 320, width: 120, height: 70, fill: '#e9e2f5', stroke: '#6b3fa0', strokeWidth: 1, label: 'Locked', locked: true, group: 'g2' },
          // A copy of the first group, with a group of its own. Its box and words were dragged in class.
          { id: 'o8', type: 'shape', shape: 'rect', layer: 'middle', z: 5, x: 360, y: 120, width: 160, height: 80, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2, movedInClass: [24, 18], group: 'g3' },
          { id: 'o9', type: 'text', layer: 'middle', z: 6, x: 380, y: 140, width: 80, autoWidth: true, text: 'A label', ...words, movedInClass: [24, 18], group: 'g3' },
          { id: 'o10', type: 'ink', layer: 'upper', z: 1, color: '#1c2530', width: 4, points: underline(370, 215), group: 'g3' },
          // The only one with its group: in no group.
          { id: 'o11', type: 'shape', shape: 'rect', layer: 'middle', z: 7, x: 100, y: 460, width: 120, height: 60, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Left over', group: 'g4' },
        ],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
