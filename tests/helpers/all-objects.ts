import { addAsset } from '../../src/format';
import type { AssetMap, InkPoint, Lesson, LessonFile } from '../../src/format';
import { buildPdf } from './minimal-pdf';

/** A gentle wave of ink across the page, pressed harder in the middle, as a pen would. */
function wave(fromX: number, y: number, length: number): InkPoint[] {
  const points: InkPoint[] = [];
  for (let step = 0; step <= 24; step++) {
    const along = step / 24;
    points.push([
      Math.round((fromX + along * length) * 100) / 100,
      Math.round((y + Math.sin(along * Math.PI * 2) * 14) * 100) / 100,
      Math.round((0.25 + 0.6 * Math.sin(along * Math.PI)) * 100) / 100,
    ]);
  }
  return points;
}

/**
 * A lesson that uses everything format version 2 can hold, for the fixture
 * that proves it all still opens and draws: both page shapes, a PDF page and
 * a blank one, every layer, text that hugs and text that wraps, every kind of
 * shape, labels on pale and dark fills, an unseen tap target, objects that
 * start hidden, tap actions, permanent ink with pen pressure, a highlighter,
 * and on the class layer class ink and a shape drawn in class.
 */
export async function allObjectsLessonFile(): Promise<LessonFile> {
  const assets: AssetMap = new Map();
  const pdf = buildPdf([{ width: 612, height: 792, gray: 0.92, text: 'Energy transfer' }]);
  const asset = await addAsset(assets, pdf, 'pdf');

  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'All Objects',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: { asset, pdfPage: 1 },
        objects: [
          // Base: a band of colour behind everything else.
          { id: 'o1', type: 'shape', shape: 'rect', layer: 'base', z: 0, x: 90, y: 110, width: 430, height: 60, fill: '#fdf0c4', stroke: null, strokeWidth: 0 },
          // Middle: text of each kind.
          { id: 'o2', type: 'text', layer: 'middle', z: 0, x: 100, y: 122, width: 190, autoWidth: true, text: 'Kinetic energy', fontSize: 28, bold: true, italic: false, align: 'left', color: '#c0392b' },
          { id: 'o3', type: 'text', layer: 'middle', z: 1, x: 100, y: 200, width: 180, text: 'Energy cannot be created or destroyed, only moved from one store to another.', fontSize: 14, bold: false, italic: true, align: 'center', color: '#1c2530' },
          { id: 'o4', type: 'text', layer: 'middle', z: 2, x: 320, y: 200, width: 190, text: 'Right-aligned\nover two lines', fontSize: 16, bold: false, italic: false, align: 'right', color: '#0b6e8f' },
          // A button that shows the answer, and the answer, which starts hidden.
          { id: 'o5', type: 'shape', shape: 'rect', layer: 'middle', z: 3, x: 100, y: 320, width: 110, height: 34, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Reveal', onTap: { toggle: ['o6'] } },
          { id: 'o6', type: 'text', layer: 'middle', z: 4, x: 230, y: 326, width: 200, autoWidth: true, text: 'The answer is 42 joules', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1e7b34', hidden: true },
          // An ellipse with no fill, a line that runs up and to the left, and a tap target with nothing to see.
          { id: 'o7', type: 'shape', shape: 'ellipse', layer: 'middle', z: 5, x: 320, y: 400, width: 170, height: 90, fill: null, stroke: '#c0392b', strokeWidth: 3 },
          { id: 'o8', type: 'shape', shape: 'line', layer: 'middle', z: 6, x: 290, y: 520, width: -190, height: -110, fill: null, stroke: '#6b3fa0', strokeWidth: 2 },
          { id: 'o9', type: 'shape', shape: 'rect', layer: 'middle', z: 7, x: 100, y: 540, width: 140, height: 60, fill: null, stroke: null, strokeWidth: 0, onTap: { toggle: ['o7', 'o8'] } },
          // Upper: permanent ink with pen pressure, a highlighter, and a shape placed above the ink.
          { id: 'o10', type: 'ink', layer: 'upper', z: 0, color: '#1c2530', width: 4, points: wave(100, 640, 400) },
          { id: 'o11', type: 'ink', layer: 'upper', z: 1, color: '#ffd60a80', width: 14, points: [[100, 136, 0.5], [200, 136, 0.5], [296, 137, 0.5]] },
          { id: 'o12', type: 'shape', shape: 'ellipse', layer: 'upper', z: 2, x: 430, y: 610, width: 60, height: 60, fill: '#1c2530', stroke: null, strokeWidth: 0, label: 'Top' },
          // The class layer: class ink, and a shape drawn in class over the one on Upper, under a dot of class ink.
          { id: 'k1', type: 'ink', layer: 'class', z: 0, color: '#0b6e8f', width: 6, points: [[360, 300, 0.5], [420, 330, 0.5], [500, 310, 0.5]] },
          { id: 'k2', type: 'ink', layer: 'class', z: 1, color: '#c0392b', width: 3, points: [[520, 700, 0.5]] },
          { id: 'o19', type: 'shape', shape: 'rect', layer: 'class', z: 2, x: 450, y: 650, width: 80, height: 60, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 2 },
        ],
      },
      {
        id: 'p2',
        size: [792, 612],
        background: null,
        objects: [
          { id: 'o13', type: 'shape', shape: 'rect', layer: 'base', z: 0, x: 60, y: 60, width: 672, height: 120, fill: '#e9e2f5', stroke: '#6b3fa0', strokeWidth: 1 },
          { id: 'o14', type: 'text', layer: 'middle', z: 0, x: 80, y: 90, width: 400, autoWidth: true, text: 'A blank landscape page', fontSize: 36, bold: true, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o15', type: 'shape', shape: 'ellipse', layer: 'middle', z: 1, x: 100, y: 260, width: 220, height: 120, fill: '#1c2530', stroke: '#c0392b', strokeWidth: 4, label: 'White on a dark fill' },
          { id: 'o16', type: 'shape', shape: 'line', layer: 'middle', z: 2, x: 400, y: 260, width: 300, height: 0, fill: null, stroke: '#1e7b34', strokeWidth: 6 },
          { id: 'o17', type: 'text', layer: 'middle', z: 3, x: 400, y: 290, width: 300, text: 'Wrapped text beside a level line, in a box three hundred points wide.', fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o18', type: 'ink', layer: 'upper', z: 0, color: '#0b6e8f', width: 6, points: wave(100, 480, 560) },
        ],
      },
    ],
  };
  return { lesson, assets };
}
