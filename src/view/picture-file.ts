import { addAsset, pictureMediaType, pictureTypeOf } from '../format';
import type { AssetMap, PictureType } from '../format';
import type { Size, StoredPicture } from '../model';

/** Something wrong with a picture file, said in words meant for the teacher. */
export class PictureError extends Error {
  override name = 'PictureError';
}

/**
 * The longest a picture is kept, along its longer side, in pixels: the width
 * of a 4K classroom panel. A bigger one is made this size on its way in.
 */
export const LONGEST_PICTURE_SIDE = 3840;

/** How closely a picture that had to be made smaller is kept, from 0 to 1, as WebP counts it. */
const SHRUNK_QUALITY = 0.9;

/**
 * Takes a picture file into a lesson's files, and says where it is there and
 * how big the picture is. It does not put the picture on a page.
 *
 * The file is kept as it came, under a name made from its contents, so the
 * same picture taken in twice is stored once. There are two exceptions. A
 * file that is not a PNG, JPEG, WebP, GIF or SVG picture, judged by what is
 * in it and not by its name, or that the browser cannot draw, is refused.
 * And a picture more than `LONGEST_PICTURE_SIDE` pixels along its longer side
 * is made that size and kept as WebP. An SVG is never made smaller: it has no
 * pixels to be too many.
 *
 * @throws PictureError if the file is not a picture that can be used
 */
export async function takeInPicture(assets: AssetMap, file: Uint8Array): Promise<StoredPicture> {
  const type = pictureTypeOf(file);
  if (type === null) throw new PictureError('This file is not a picture OpenPresent can use. It takes PNG, JPEG, WebP, GIF and SVG pictures.');

  const drawn = await draw(file, type);
  const longest = Math.max(drawn.naturalWidth, drawn.naturalHeight);
  if (type === 'svg' || longest <= LONGEST_PICTURE_SIDE) {
    return { asset: await addAsset(assets, file, type), width: drawn.naturalWidth, height: drawn.naturalHeight };
  }

  const smaller = await shrunk(drawn, LONGEST_PICTURE_SIDE / longest);
  return { asset: await addAsset(assets, smaller.bytes, 'webp'), ...smaller.size };
}

/** A picture file drawn by the browser, which is the one way to learn how big the picture in it is. */
async function draw(file: Uint8Array, type: PictureType): Promise<HTMLImageElement> {
  const address = URL.createObjectURL(new Blob([file as Uint8Array<ArrayBuffer>], { type: pictureMediaType(`.${type}`) ?? '' }));
  try {
    const img = new Image();
    img.src = address;
    await img.decode();
    if (img.naturalWidth === 0 || img.naturalHeight === 0) throw new Error('The picture has no size.');
    return img;
  } catch {
    throw new PictureError('This picture could not be read. The file may be damaged.');
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** A picture made smaller, in proportion, as the bytes of a WebP file. */
async function shrunk(picture: HTMLImageElement, scale: number): Promise<{ bytes: Uint8Array; size: Size }> {
  const size = {
    width: Math.max(1, Math.round(picture.naturalWidth * scale)),
    height: Math.max(1, Math.round(picture.naturalHeight * scale)),
  };
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new PictureError('This picture is too big, and could not be made smaller.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, size.width, size.height);
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: SHRUNK_QUALITY });
  return { bytes: new Uint8Array(await blob.arrayBuffer()), size };
}
