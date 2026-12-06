import type { Lesson } from '../../src/format';

/**
 * A lesson to try the revealer on. Two portrait pages. On the first, a
 * question `o1` near the top, and further down a button `o2` that shows an
 * answer `o3`, which starts hidden. On the second, one line of words.
 */
export function revealerLesson(): Lesson {
  const words = { type: 'text', layer: 'middle', width: 300, autoWidth: true, fontSize: 24, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  return {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Covered',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { ...words, id: 'o1', z: 0, x: 72, y: 60, text: 'What is energy measured in?' },
          { id: 'o2', type: 'shape', layer: 'middle', z: 1, shape: 'rect', x: 72, y: 300, width: 140, height: 50, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5, label: 'Reveal', onTap: { toggle: ['o3'] } },
          { ...words, id: 'o3', z: 2, x: 260, y: 310, text: 'The joule', hidden: true },
        ],
      },
      {
        id: 'p2',
        size: [612, 792],
        background: null,
        objects: [{ ...words, id: 'o4', z: 0, x: 72, y: 60, text: 'And power?' }],
      },
    ],
  };
}
