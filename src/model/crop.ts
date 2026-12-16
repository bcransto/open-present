import type { LessonObject } from '../format';
import type { ObjectPatch } from './commands';
import { turnedAbout } from './geometry';
import type { Point } from './geometry';
import { saved } from './hundredths';
import { SMALLEST_PICTURE_SIDE, cropOf, mirroredAcross, rotationOf } from './kinds';
import { PULLS } from './resize';
import type { BoxHandle } from './resize';

/**
 * Cropping a picture: where the whole of it is around the part that shows,
 * what dragging a crop handle shows, and the change that saves it. Nothing
 * here knows about the screen.
 *
 * A picture's place and size are those of the part that shows, so nothing
 * else in the app has to know about a crop: moving, sizing, turning, lining
 * up and the rest work on that box. Only drawing a picture and cropping it do.
 *
 * While it is being cropped a picture is worked on as the whole of it is seen
 * on the page, mirrored if it is, in a frame of its own that is upright
 * however the picture is turned: points across and down from the whole
 * picture's top-left corner. Only when it is saved is the part that shows
 * turned into fractions of the file's own picture, the way round that is.
 *
 * How it is rounded. The fractions are saved as they are worked out, with no
 * rounding: it is the points that are rounded. The whole picture is put on
 * the hundredths of a point, its corner and its size, and so is each side a
 * handle is left at. So the part that shows is on the hundredths too, and
 * its fractions say exactly where in the whole it is: worked back from them
 * the whole picture is the very one it was. However often a picture is
 * cropped it does not drift, and cropped back to the whole it is the place
 * and the size it was before it was ever cropped.
 *
 * For a turned picture one more number is rounded: the corner of the part
 * that shows, on the page, which can put what shows as much as half a
 * hundredth of a point from where it was, each way. The next crop starts by
 * putting the whole picture's corner back on the hundredths, which takes
 * exactly that off again: see `cornerKept` and `cornerBack`.
 *
 * A cropped picture that has since been resized, or whose crop was written by
 * hand, has a whole that need not be on the hundredths, and the next crop
 * puts it there, once. What that can cost, each way on the page, if the
 * picture's own numbers are on the hundredths:
 *
 * - Upright, less than a hundredth of a point. The whole's length is rounded
 *   by up to half a hundredth, and a place in the picture moves by no more
 *   than its share of that. The side that the place is measured from is
 *   rounded by up to half a hundredth more.
 * - Turned, less than 0.0242. Those two, a hundredth along each of the
 *   picture's own sides, come to 0.01414 at most along one of the page's, at
 *   45 degrees. The whole's corner is put on the hundredths, and then the
 *   corner of the part that shows: half a hundredth each.
 *
 * One that has been turned since, and not resized, still has a whole whose
 * size is on the hundredths, so only those last two count: a hundredth. From
 * then on the whole stays where it was put, so more crops add nothing.
 */

/** The sides of the part of a picture that shows, in points from the top-left corner of the whole of it as it is seen. */
export interface CropSides {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The whole of a picture, where it would be drawn if nothing of it were cropped away, and the part of it that shows. */
export interface WholePicture {
  /** Where its top-left corner is on the page, in points. It is turned about this. */
  corner: Point;
  width: number;
  height: number;
  /** How far it is turned, in degrees clockwise. */
  rotation: number;
  shows: CropSides;
}

/** Something to crop a picture by: a corner or a side of the part that shows. */
export type CropHandle = BoxHandle;

/** The handles a picture is cropped by, in the order they go round it from the top-left. */
export const CROP_HANDLES = Object.keys(PULLS) as readonly CropHandle[];

/** How near to half-way between two hundredths still counts as half-way, in hundredths: more than the sums can be out by. */
const HAIR = 1e-6;

/** A place on the hundredths, with half-way going up. */
const cornerKept = (value: number): number => Math.floor(value * 100 + 0.5 + HAIR) / 100 + 0;

/**
 * A place on the hundredths, with half-way going down. A corner that was half
 * a hundredth off because `cornerKept` put it up is put back by this, where
 * rounding half-way up again would leave it a hundredth from where it was.
 */
const cornerBack = (value: number): number => Math.ceil(value * 100 - 0.5 - HAIR) / 100 + 0;

/**
 * The whole of a picture, and the part of it that shows, as they are seen on
 * the page. `null` for anything but a picture.
 */
export function wholePictureOf(object: LessonObject): WholePicture | null {
  if (object.type !== 'image') return null;
  const picture = object as Extract<LessonObject, { type: 'image' }>;
  const { x, y, width, height } = cropOf(picture) ?? { x: 0, y: 0, width: 1, height: 1 };
  const mirrored = mirroredAcross(picture);
  const [wide, tall] = [saved(picture.width / width), saved(picture.height / height)];
  // Mirrored, what is cropped off the file's right is missing on the left as it is seen.
  const [left, right] = sidesSeen(x, width, wide, mirrored.includes('horizontal'));
  const [top, bottom] = sidesSeen(y, height, tall, mirrored.includes('vertical'));
  const rotation = rotationOf(picture);
  // Back from the corner of the part that shows, which is what the picture's place is, to the corner of the whole.
  const [cornerX, cornerY] = turnedAbout([picture.x - left, picture.y - top], [picture.x, picture.y], rotation);
  return { corner: [cornerBack(cornerX), cornerBack(cornerY)], width: wide, height: tall, rotation, shows: { left, top, right, bottom } };
}

/** Where a part of something this long starts and ends as it is seen, given as fractions of it the way round its file has it. */
function sidesSeen(from: number, size: number, length: number, mirrored: boolean): [start: number, end: number] {
  const start = mirrored ? 1 - from - size : from;
  return [saved(start * length), saved((start + size) * length)];
}

/** The other way: the fractions of something this long, as its file has it, of a part that is seen to start and end at these places. */
function fractionsOf(start: number, end: number, length: number, mirrored: boolean): [from: number, size: number] {
  return [(mirrored ? length - end : start) / length, (end - start) / length];
}

/** A point on the page as it is in the whole picture's own frame: how far across and down from its top-left corner. */
export function pointInPicture({ corner, rotation }: WholePicture, point: Point): [x: number, y: number] {
  const [x, y] = turnedAbout(point, corner, -rotation);
  return [x - corner[0], y - corner[1]];
}

/** Where a crop handle is, in the whole picture's own frame: on a corner of the part that shows, or half-way along a side. */
export function cropHandleAt({ left, top, right, bottom }: CropSides, handle: CropHandle): [x: number, y: number] {
  const [across, down] = PULLS[handle];
  return [left + ((right - left) * (across + 1)) / 2, top + ((bottom - top) * (down + 1)) / 2];
}

/**
 * The part that shows when a handle is dragged to a point in the whole
 * picture's own frame. Only the sides the handle is on move. Each stops at
 * the picture's edge, and short of the side opposite by the least a picture
 * can be, so two handles are never dragged past each other.
 *
 * It does not stop at the edge of the page. What was cropped away can lie
 * beyond that, and has to be in reach to be shown again.
 */
export function cropDragged(whole: WholePicture, shows: CropSides, handle: CropHandle, to: Point): CropSides {
  const [across, down] = PULLS[handle];
  const [left, right] = sideDragged(across, shows.left, shows.right, whole.width, to[0]);
  const [top, bottom] = sideDragged(down, shows.top, shows.bottom, whole.height, to[1]);
  return { left, top, right, bottom };
}

/** Where a part starts and ends, along something this long, once one of the two is dragged to a place: -1 its start, 1 its end, 0 neither. */
function sideDragged(which: -1 | 0 | 1, start: number, end: number, length: number, to: number): [start: number, end: number] {
  if (which === -1) return [saved(Math.max(0, Math.min(to, end - SMALLEST_PICTURE_SIDE))), end];
  if (which === 1) return [start, saved(Math.min(length, Math.max(to, start + SMALLEST_PICTURE_SIDE)))];
  return [start, end];
}

/**
 * The change that leaves a picture showing a part of itself, with what shows
 * where it was on the page and as big as it was. Its place and its size are
 * changed to those of the part, and a part that is the whole takes the crop
 * off. Only the numbers the crop changes are in it. `null` for anything but a
 * picture, and for the part that shows already.
 */
export function cropPatch(object: LessonObject, { left, top, right, bottom }: CropSides): ObjectPatch | null {
  const whole = wholePictureOf(object);
  if (!whole) return null;
  const { corner, width, height, rotation, shows } = whole;
  const across = left !== shows.left || right !== shows.right;
  const down = top !== shows.top || bottom !== shows.bottom;
  if (!across && !down) return null;

  const mirrored = mirroredAcross(object);
  const now = cropOf(object) ?? { x: 0, y: 0, width: 1, height: 1 };
  // A direction that was not cropped this time keeps the very fractions it had.
  const [x, wide] = across ? fractionsOf(left, right, width, mirrored.includes('horizontal')) : [now.x, now.width];
  const [y, tall] = down ? fractionsOf(top, bottom, height, mirrored.includes('vertical')) : [now.y, now.height];
  const isWhole = left === 0 && top === 0 && right === width && bottom === height;

  // The picture's place is the corner of what shows. Upright, each number of it is moved by its own side.
  // Turned, both are, by either side.
  const [cornerX, cornerY] = turnedAbout([corner[0] + left, corner[1] + top], corner, rotation);
  const [movedAcross, movedDown] = [left !== shows.left, top !== shows.top];
  const turned = rotation !== 0 && (movedAcross || movedDown);
  return {
    ...((movedAcross || turned) && { x: cornerKept(cornerX) }),
    ...((movedDown || turned) && { y: cornerKept(cornerY) }),
    ...(across && { width: saved(right - left) }),
    ...(down && { height: saved(bottom - top) }),
    crop: isWhole ? undefined : { x, y, width: wide, height: tall },
  };
}
