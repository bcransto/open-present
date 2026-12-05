import { addAsset } from '../../src/format';
import type { AssetMap, Lesson, LessonFile } from '../../src/format';
import { minimalPdf } from './minimal-pdf';

/**
 * The sample lesson from the handoff brief: one Letter page over a PDF, with a
 * hidden text box (o1), a button that reveals it (o2), a stroke of permanent
 * ink (o3) and a stroke of class ink (k1) on the class layer. A fresh copy on
 * every call.
 */
export function sampleLesson(): Lesson {
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Energy Transfer',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: { asset: 'assets/3f9a0c.pdf', pdfPage: 1 },
        objects: [
          {
            id: 'o1',
            type: 'text',
            layer: 'middle',
            z: 0,
            x: 72,
            y: 140,
            width: 300,
            text: 'Kinetic energy',
            fontSize: 18,
            bold: true,
            italic: false,
            align: 'left',
            color: '#1c2530',
            hidden: true,
          },
          {
            id: 'o2',
            type: 'shape',
            shape: 'rect',
            layer: 'middle',
            z: 1,
            x: 72,
            y: 100,
            width: 90,
            height: 28,
            fill: '#d6ecf3',
            stroke: '#0b6e8f',
            strokeWidth: 1,
            label: 'Reveal',
            onTap: { toggle: ['o1'] },
          },
          {
            id: 'o3',
            type: 'ink',
            layer: 'upper',
            z: 0,
            color: '#c0392b',
            width: 3,
            points: [
              [100, 200, 0.5],
              [104, 203, 0.6],
            ],
          },
          {
            id: 'k1',
            type: 'ink',
            layer: 'class',
            z: 0,
            color: '#1c2530',
            width: 3,
            points: [
              [300, 400, 0.5],
              [306, 402, 0.5],
            ],
          },
        ],
      },
    ],
  };
}

/** The sample lesson with a real PDF in its assets, ready to be written as a `.op` file. */
export async function sampleLessonFile(): Promise<LessonFile> {
  const lesson = sampleLesson();
  const assets: AssetMap = new Map();
  const asset = await addAsset(assets, minimalPdf(), 'pdf');
  for (const page of lesson.pages) page.background = { asset, pdfPage: 1 };
  return { lesson, assets };
}
