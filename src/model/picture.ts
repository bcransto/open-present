import type { Size } from './geometry';
import { toHundredths } from './ink';
import type { ShapeBox } from './shape';

/**
 * The room left clear all round a new picture that has to be brought down to
 * fit its page, in points: half an inch.
 */
export const PICTURE_MARGIN = 36;

/**
 * A picture's file once it is in the lesson: its path there, such as
 * `assets/<sha256>.png`, and the size of the picture in it, in pixels.
 */
export interface StoredPicture extends Size {
  asset: string;
}

/**
 * The box a new picture is given on a page: how big it is, and where.
 *
 * It is its own size, a pixel of its file to a point. If that is too big to
 * fit on the page with room all round it, it is brought down in proportion
 * until it does. The room is `PICTURE_MARGIN`, or a tenth of the page's
 * shorter side on a page too small for that. It is never made bigger, and
 * never less than a point across or down.
 *
 * Its middle goes where it was dropped. With no such place, it goes in the
 * middle of the page. Either way it is then moved by as little as keeps the
 * whole of it on the page.
 *
 * @param natural the size of the picture in its file, in pixels
 * @param at where the middle of the picture is wanted, in points
 */
export function pictureBox(pageSize: readonly [width: number, height: number], natural: Size, at?: readonly [x: number, y: number]): ShapeBox {
  const [pageWidth, pageHeight] = pageSize;
  const margin = Math.min(PICTURE_MARGIN, Math.min(pageWidth, pageHeight) / 10);
  const scale = Math.min(1, (pageWidth - 2 * margin) / natural.width, (pageHeight - 2 * margin) / natural.height);
  const width = Math.max(1, toHundredths(natural.width * scale));
  const height = Math.max(1, toHundredths(natural.height * scale));

  const [middleX, middleY] = at ?? [pageWidth / 2, pageHeight / 2];
  const onPage = (wanted: number, size: number, most: number): number => toHundredths(Math.max(0, Math.min(wanted, most - size))) + 0;
  return { x: onPage(middleX - width / 2, width, pageWidth), y: onPage(middleY - height / 2, height, pageHeight), width, height };
}
