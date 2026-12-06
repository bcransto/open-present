import type { Lesson, LessonFile } from '../../src/format';

/**
 * A lesson of objects that are turned, for the fixture that proves a saved
 * angle still opens and draws: rectangles, ellipses and text boxes at angles
 * all round the clock, each turned about its own top-left corner. Among them
 * are a label, text that wraps and text that hugs its words, a button and the
 * answer it shows, which starts hidden, one that was dragged in class, and one
 * drawn on the class layer. The heading is not turned, to show which way is up.
 *
 * A line and a stroke of ink save no angle: they are turned by moving their
 * points, so one that has been turned is in every other fixture already.
 */
export function turnedLessonFile(): Promise<LessonFile> {
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Turned',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 200, autoWidth: true, text: 'Turned objects', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },
          // Thirty degrees, with a label that turns with it.
          { id: 'o2', type: 'shape', shape: 'rect', layer: 'middle', z: 1, x: 120, y: 120, width: 160, height: 60, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2, label: 'Thirty', rotation: 30 },
          // Turned back the other way, so it swings up and to the right of its corner.
          { id: 'o3', type: 'shape', shape: 'ellipse', layer: 'middle', z: 2, x: 330, y: 250, width: 170, height: 80, fill: null, stroke: '#0b6e8f', strokeWidth: 3, rotation: 315 },
          // A quarter turn: text that wraps at its width, reading down the page.
          { id: 'o4', type: 'text', layer: 'middle', z: 3, x: 560, y: 300, width: 180, text: 'A quarter turn, wrapped at one hundred and eighty points.', fontSize: 16, bold: false, italic: false, align: 'center', color: '#1c2530', rotation: 90 },
          // Upside down, hugging its words.
          { id: 'o5', type: 'text', layer: 'middle', z: 4, x: 300, y: 430, width: 150, autoWidth: true, text: 'Upside down', fontSize: 24, bold: false, italic: true, align: 'left', color: '#6b3fa0', rotation: 180 },
          // A button that shows its answer, each turned a little, the answer hidden at the start.
          { id: 'o6', type: 'shape', shape: 'rect', layer: 'middle', z: 5, x: 80, y: 470, width: 110, height: 34, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Reveal', rotation: 12, onTap: { toggle: ['o7'] } },
          { id: 'o7', type: 'text', layer: 'middle', z: 6, x: 220, y: 520, width: 200, autoWidth: true, text: 'Forty-two joules', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1e7b34', hidden: true, rotation: 347.5 },
          // Dragged in class: while teaching it is drawn that far off, and still turned about its corner.
          { id: 'o8', type: 'shape', shape: 'rect', layer: 'middle', z: 7, x: 140, y: 600, width: 120, height: 50, fill: '#e9e2f5', stroke: '#6b3fa0', strokeWidth: 1, rotation: 45, movedInClass: [60, -20] },
          // A label on a dark fill, more than half-way round.
          { id: 'o9', type: 'shape', shape: 'ellipse', layer: 'upper', z: 0, x: 470, y: 560, width: 120, height: 70, fill: '#1c2530', stroke: null, strokeWidth: 0, label: 'Round', rotation: 200.25 },
          // Drawn in class, three quarters of the way round.
          { id: 'o10', type: 'shape', shape: 'rect', layer: 'class', z: 0, x: 420, y: 740, width: 100, height: 40, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2, rotation: 270 },
        ],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
