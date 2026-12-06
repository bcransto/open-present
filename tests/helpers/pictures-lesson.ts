import { addAsset } from '../../src/format';
import type { AssetMap, Lesson, LessonFile } from '../../src/format';
import { discPng, quartersPng, ringSvg } from './picture-files';

/**
 * A lesson of pictures, for the fixture that proves a picture still opens
 * and draws: a PNG at its own proportions and the same file placed again,
 * smaller and turned; an SVG, and the same SVG turned a quarter turn; a PNG
 * that is see-through round a disc, over a shape; a picture that is a button
 * and the picture it shows, which starts hidden; one that is locked, one on
 * Base under text, and one that was dragged in class. On the second page, a
 * landscape one, pictures are given boxes out of their proportions.
 *
 * It holds three files, each once: the four-coloured PNG is placed six times.
 */
export async function picturesLessonFile(): Promise<LessonFile> {
  const assets: AssetMap = new Map();
  const quarters = await addAsset(assets, quartersPng(), 'png');
  const ring = await addAsset(assets, ringSvg(), 'svg');
  const disc = await addAsset(assets, discPng(), 'png');
  const lesson: Lesson = {
    format: 'openpresent',
    formatVersion: 2,
    title: 'Pictures',
    pages: [
      {
        id: 'p1',
        size: [612, 792],
        background: null,
        objects: [
          { id: 'o1', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 200, autoWidth: true, text: 'Pictures', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },
          // A PNG, four times its own size, and the same file again, smaller and turned twenty degrees.
          { id: 'o2', type: 'image', layer: 'middle', z: 1, x: 60, y: 100, width: 160, height: 120, asset: quarters },
          { id: 'o3', type: 'image', layer: 'middle', z: 2, x: 300, y: 110, width: 80, height: 60, asset: quarters, rotation: 20 },
          // An SVG, drawn as sharp as the screen at any size, and the same one on its side.
          { id: 'o4', type: 'image', layer: 'middle', z: 3, x: 60, y: 260, width: 180, height: 120, asset: ring },
          { id: 'o5', type: 'image', layer: 'middle', z: 4, x: 420, y: 250, width: 120, height: 80, asset: ring, rotation: 90 },
          // A see-through picture over a shape, which shows round the disc.
          { id: 'o6', type: 'shape', shape: 'rect', layer: 'base', z: 0, x: 430, y: 90, width: 130, height: 110, fill: '#fdf0c4', stroke: '#c0392b', strokeWidth: 2 },
          { id: 'o7', type: 'image', layer: 'middle', z: 5, x: 450, y: 100, width: 90, height: 90, asset: disc },
          // A picture that is a button, and the picture it shows, which starts hidden.
          { id: 'o8', type: 'image', layer: 'middle', z: 6, x: 60, y: 430, width: 60, height: 60, asset: disc, onTap: { toggle: ['o9'] } },
          { id: 'o9', type: 'image', layer: 'middle', z: 7, x: 150, y: 420, width: 120, height: 90, asset: quarters, hidden: true },
          // Locked, so that it stays put: the corner of a worksheet, say.
          { id: 'o10', type: 'image', layer: 'upper', z: 0, x: 492, y: 692, width: 80, height: 60, asset: quarters, locked: true },
          // On Base, behind the words written over it.
          { id: 'o11', type: 'image', layer: 'base', z: 1, x: 60, y: 560, width: 240, height: 160, asset: ring },
          { id: 'o12', type: 'text', layer: 'middle', z: 8, x: 80, y: 563, width: 200, text: 'Words over a picture', fontSize: 14, bold: true, italic: false, align: 'center', color: '#1c2530' },
          // Dragged in class: while teaching it is drawn that far off, and still turned about its corner.
          { id: 'o13', type: 'image', layer: 'middle', z: 9, x: 340, y: 470, width: 100, height: 75, asset: quarters, rotation: 345, movedInClass: [50, 40] },
        ],
      },
      {
        id: 'p2',
        size: [792, 612],
        background: null,
        objects: [
          { id: 'o14', type: 'text', layer: 'middle', z: 0, x: 60, y: 40, width: 400, autoWidth: true, text: 'Stretched and squashed', fontSize: 28, bold: true, italic: false, align: 'left', color: '#1c2530' },
          // Out of proportion on purpose. The PNG is pulled wide and stretches. The SVG's box is pulled tall,
          // and it keeps its own proportions in the middle of it, as a browser draws an SVG that says what they are.
          { id: 'o15', type: 'image', layer: 'middle', z: 1, x: 60, y: 120, width: 400, height: 90, asset: quarters },
          { id: 'o16', type: 'image', layer: 'middle', z: 2, x: 540, y: 120, width: 90, height: 400, asset: ring },
          { id: 'o17', type: 'image', layer: 'middle', z: 3, x: 120, y: 280, width: 300, height: 200, asset: ring, rotation: 350 },
        ],
      },
    ],
  };
  return { lesson, assets };
}
