import type { Lesson, LessonFile } from '../../src/format';

/**
 * A lesson of objects that do something when tapped while teaching, for the
 * fixture that proves a saved jump and a saved web link still open. Neither
 * draws anything, so the pages look as they would without them: what the
 * fixture holds is the two fields.
 *
 * Page 1, a menu:
 *   o2   a button of the old sort, which shows and hides `o3`
 *   o4   jumps to a chosen page, the second, kept by its id
 *   o5   jumps to the next page, `o6` to the last
 *   o7   a polygon that opens a web link
 *   o8   a text box that opens one with a path, a query and a fragment, over plain `http`
 *   o9   a locked box that jumps to the first page
 *   o10  jumps to a page that is not in the lesson, as a copy of the app from
 *        before jumps leaves one when it deletes the page. It does nothing.
 *   o11  holds a list to show and hide and a jump as well, which this app
 *        never writes: a copy from before jumps makes one by ticking an
 *        object for something that jumps. It shows and hides.
 *
 * Page 2:
 *   o12  goes back to where the teacher was, `o13` to the page before, `o14` to the first
 */
export function tapsLessonFile(): Promise<LessonFile> {
  const words = { fontSize: 18, bold: false, italic: false, align: 'left', color: '#1c2530' } as const;
  const box = { type: 'shape', shape: 'rect', layer: 'middle', width: 150, height: 44, fill: '#d6ecf3', stroke: '#0b6e8f', strokeWidth: 1.5 } as const;
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Taps',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 120, autoWidth: true, text: 'Taps', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },
          { id: 'o2', ...box, z: 1, x: 60, y: 110, label: 'Show', onTap: { toggle: ['o3'] } },
          { id: 'o3', type: 'text', layer: 'middle', z: 2, x: 240, y: 120, width: 200, text: 'Shown by a tap', ...words, hidden: true },
          { id: 'o4', ...box, z: 3, x: 60, y: 180, label: 'Page 2', jump: { to: 'page', page: 'p2' } },
          { id: 'o5', ...box, shape: 'ellipse', z: 4, x: 240, y: 180, label: 'Next', jump: { to: 'next' } },
          { id: 'o6', ...box, z: 5, x: 420, y: 180, label: 'Last', jump: { to: 'last' } },
          {
            id: 'o7',
            type: 'polygon',
            layer: 'middle',
            z: 6,
            points: [
              [60, 300],
              [135, 250],
              [210, 300],
              [135, 350],
            ],
            fill: '#fdf0c4',
            stroke: '#c0392b',
            strokeWidth: 2,
            link: 'https://example.com/',
          },
          { id: 'o8', type: 'text', layer: 'middle', z: 7, x: 240, y: 290, width: 200, text: 'A web link', ...words, link: 'http://example.org/a/page?of=it#here' },
          { id: 'o9', ...box, z: 8, x: 60, y: 400, label: 'First', locked: true, jump: { to: 'first' } },
          { id: 'o10', ...box, z: 9, x: 240, y: 400, label: 'Gone', jump: { to: 'page', page: 'p9' } },
          { id: 'o11', ...box, z: 10, x: 420, y: 400, label: 'Both', onTap: { toggle: ['o3'] }, jump: { to: 'last' } },
        ],
      },
      {
        id: 'p2',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o12', ...box, z: 0, x: 60, y: 110, label: 'Back', jump: { to: 'back' } },
          { id: 'o13', ...box, z: 1, x: 240, y: 110, label: 'Previous', jump: { to: 'previous' } },
          { id: 'o14', ...box, z: 2, x: 420, y: 110, label: 'First', jump: { to: 'first' } },
        ],
      },
    ],
  };
  return Promise.resolve({ lesson, assets: new Map() });
}
