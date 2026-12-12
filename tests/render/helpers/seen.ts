import type { Page } from '@playwright/test';

/**
 * Everything on the page in view, as the browser has drawn it, written out
 * as lines of text: each object's stacking order, whether it can be seen, its
 * place and size in page points, and the colours and type it is drawn with.
 *
 * It is read from the drawn page alone, never from the app's own idea of the
 * lesson, so it holds whatever the drawing code actually did. A picture can
 * miss a small change; this cannot, because every number is compared exactly.
 *
 *   page p1, 612 x 792 points, prep
 *   o1  order 0  opacity 1  box 90 110 430 60
 *       rect  box 90 110 430 60  fill rgb(253, 240, 196)  stroke none  0px
 *   o2  order 1  opacity 1  box 100 122 196.5 39.2
 *       words "Kinetic energy"  box …  rgb(192, 57, 43)  28px 700 normal left
 *   o4  order 3  opacity 1  box 60 260 180 120
 *       picture assets/5c1e….svg  box 60 260 180 120  120 x 80 pixels
 *   o5  order 4  opacity 1  box 60 400 120 100
 *       polygon  box 60 400 120 100  fill rgb(214, 236, 243)  stroke rgb(11, 110, 143)  1.5px  corners 60,0 120,100 0,100
 *   class ink k1  box …  fill rgb(11, 110, 143)  outline 412 characters, 5f0c9a11
 */
export async function whatIsOnThePage(page: Page): Promise<string> {
  const lines = await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('.op-surface')!;
    const frame = surface.getBoundingClientRect();
    // The surface is laid out in page points and scaled to the screen as a whole.
    const scale = frame.width / surface.offsetWidth;
    const round = (value: number): number => Math.round(value * 100) / 100 + 0;
    const boxOf = (element: Element): string => {
      const box = element.getBoundingClientRect();
      const numbers = [(box.left - frame.left) / scale, (box.top - frame.top) / scale, box.width / scale, box.height / scale];
      return `box ${numbers.map(round).join(' ')}`;
    };
    /** A short stand-in for a long outline: any change to the outline changes it. */
    const fingerprint = (text: string): string => {
      let hash = 5381;
      for (let index = 0; index < text.length; index++) hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
      return `${text.length} characters, ${hash.toString(16).padStart(8, '0')}`;
    };
    /**
     * How far an element is turned, for one that is: `  turned 30`, in degrees
     * clockwise. Nothing for one that is upright, so its line reads as it did
     * before anything could be turned. The box beside it is the upright
     * rectangle around the element as turned.
     */
    const turnOf = (style: CSSStyleDeclaration): string => {
      const matrix = new DOMMatrixReadOnly(style.transform);
      if (matrix.b === 0 && matrix.a > 0) return '';
      return `  turned ${round((((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI) + 360) % 360)}`;
    };
    const DRAWN = new Set(['rect', 'ellipse', 'circle', 'line', 'polygon', 'polyline', 'path']);
    const ownWords = (element: Element): string =>
      [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? '')
        .join('');

    /** One line for each thing drawn inside an element: its outlines and its words. */
    const partsOf = (root: Element): string[] => {
      const parts: string[] = [];
      for (const element of [root, ...root.querySelectorAll('*')]) {
        const style = getComputedStyle(element);
        const tag = element.tagName.toLowerCase();
        if (element instanceof SVGElement && DRAWN.has(tag)) {
          const outline = tag === 'path' ? `  outline ${fingerprint(element.getAttribute('d') ?? '')}` : '';
          // A polygon's corners, from the corner of its own box: two polygons can fill the same box.
          const corners = tag === 'polygon' ? `  corners ${element.getAttribute('points') ?? ''}` : '';
          parts.push(`${tag}  ${boxOf(element)}  fill ${style.fill}  stroke ${style.stroke}  ${style.strokeWidth}${outline}${corners}`);
        } else if (element instanceof HTMLImageElement) {
          // A picture: which file of the lesson's it shows, and how big the picture in that file is.
          const file = element.closest<HTMLElement>('[data-asset]')?.dataset.asset;
          parts.push(`picture ${file}  ${boxOf(element)}  ${element.naturalWidth} x ${element.naturalHeight} pixels`);
        } else if (element instanceof HTMLElement && element.classList.contains('is-empty')) {
          // A picture with no file that can be drawn, shown as an empty box.
          parts.push(`no picture ${element.dataset.asset}  ${boxOf(element)}`);
        } else if (element instanceof HTMLElement && ownWords(element) !== '') {
          const type = `${style.fontSize} ${style.fontWeight} ${style.fontStyle} ${style.textAlign}`;
          parts.push(`words ${JSON.stringify(ownWords(element))}  ${boxOf(element)}  ${style.color}  ${type}`);
        }
      }
      return parts;
    };

    const sheet = document.querySelector<HTMLElement>('.op-page')!;
    const viewport = document.querySelector<HTMLElement>('.op-viewport')!;
    const out = [
      `page ${sheet.dataset.pageId}, ${surface.offsetWidth} x ${surface.offsetHeight} points, ${viewport.dataset.mode}`,
    ];

    const objects = [...surface.querySelectorAll<HTMLElement>('[data-object-id]')]
      .map((element) => ({ element, style: getComputedStyle(element) }))
      .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex));
    for (const { element, style } of objects) {
      const id = element.dataset.objectId;
      if (style.display === 'none' || style.visibility === 'hidden') {
        out.push(`${id}  order ${style.zIndex}  not shown`);
        continue;
      }
      out.push(`${id}  order ${style.zIndex}  opacity ${style.opacity}  ${boxOf(element)}${turnOf(style)}`);
      for (const part of partsOf(element)) out.push(`    ${part}`);
    }

    for (const path of surface.querySelectorAll<SVGPathElement>('svg.op-class-ink path')) {
      const style = getComputedStyle(path);
      const outline = fingerprint(path.getAttribute('d') ?? '');
      out.push(`class ink ${path.dataset.strokeId}  ${boxOf(path)}  fill ${style.fill}  outline ${outline}`);
    }
    return out;
  });
  return `${lines.join('\n')}\n`;
}

/** The sides a drawn box is compared by. */
export const SIDES = ['left', 'top', 'width', 'height'] as const;

/**
 * How far a side of an object's drawn box may be from where the lesson puts
 * it, in points. The lesson's own number is the true one. Nothing drawn in
 * the right place is further out than this, and it is no looser than that.
 *
 * Chrome lays an element out on a grid of sixty-fourths of a pixel, and cuts
 * a length down to it: a shape saved 129.99996 wide is laid out 129.984375
 * wide, a whole sixty-fourth less. The objects are laid out on the page's
 * surface, which is in points and is scaled to the screen as a whole
 * afterwards, so that grid is a sixty-fourth of a point at any size of
 * window. An element's left, top, width and height are each put on it
 * separately, and each can be a sixty-fourth out.
 *
 * For an upright object those four are the four sides compared, so each may
 * be a sixty-fourth out.
 *
 * A turned object is compared by the upright rectangle around it. Turned by
 * an angle a, that is as wide as `width * |cos a| + height * |sin a|`, and as
 * tall as `width * |sin a| + height * |cos a|`. So it carries what the width
 * and the height are each out by, weighted so: at most `|cos a| + |sin a|`
 * sixty-fourths, which is from 1 to 1.42 of them. Its left and top are the
 * place it is turned about, a sixty-fourth out itself, less or plus such a
 * sum of its turned width and height: at most `1 + |cos a| + |sin a|`.
 *
 * A thousandth is added for the sums done on the way: a box is read from the
 * screen in pixels and divided back into points.
 *
 * The most this comes to is 0.039 of a point. An object a twentieth of a
 * point from its place is outside it, and so is one turned a tenth of a
 * degree too far, if it is an inch across. It first went wrong on Linux,
 * where a scrollbar leaves the page another scale, and the exit test's
 * turned ellipse, dragged out by the mouse, came a hair under 130 by 80: its
 * rectangle was 0.0213 narrower and shorter than worked out, which is
 * `(cos 30 + sin 30) / 64`, against a flat sixty-fourth allowed.
 *
 * @param turned how far the object is turned, in degrees: 0 for one that is upright, or a line
 */
export function drawnWithin(side: (typeof SIDES)[number], turned: number): number {
  const GRID = 1 / 64;
  const SUMS = 0.001;
  if (turned === 0) return GRID + SUMS;
  const radians = (turned * Math.PI) / 180;
  const spread = Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians));
  return (side === 'width' || side === 'height' ? spread : 1 + spread) * GRID + SUMS;
}

/** A rectangle on the page, in points from its top-left. */
export interface DrawnBox {
  left: number;
  top: number;
  width: number;
  height: number;
  /** How big the object's own box is, before it is turned. The same as `width` and `height` for one that is not turned. */
  own: { width: number; height: number };
}

/**
 * The box each object on the page in view is drawn in, by its id, read from
 * the screen: the upright rectangle around it as it is drawn, turned if it
 * is. An object that is not showing is left out.
 */
export async function drawnBoxes(page: Page): Promise<Record<string, DrawnBox>> {
  return page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('.op-surface')!;
    const frame = surface.getBoundingClientRect();
    const scale = frame.width / surface.offsetWidth;
    const boxes: Record<string, { left: number; top: number; width: number; height: number; own: { width: number; height: number } }> = {};
    for (const element of surface.querySelectorAll<HTMLElement>('[data-object-id]')) {
      const style = getComputedStyle(element);
      if (style.display === 'none') continue;
      const box = element.getBoundingClientRect();
      // Its own size is read with the turn taken off for a moment, before anything is painted.
      const transform = element.style.transform;
      element.style.transform = '';
      const upright = element.getBoundingClientRect();
      element.style.transform = transform;
      boxes[element.dataset.objectId!] = {
        own: { width: upright.width / scale, height: upright.height / scale },
        left: (box.left - frame.left) / scale,
        top: (box.top - frame.top) / scale,
        width: box.width / scale,
        height: box.height / scale,
      };
    }
    return boxes;
  });
}
