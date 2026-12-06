/**
 * The types of file a picture can be. Each is kept in the lesson file under
 * its own name here as its extension: `assets/<sha256>.png`.
 */
const PICTURE_TYPES = ['png', 'jpg', 'webp', 'gif', 'svg'] as const;
export type PictureType = (typeof PICTURE_TYPES)[number];

/** What a browser calls each type of picture file. */
const MEDIA_TYPES: Record<PictureType, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

/**
 * What a browser calls the type of a picture's file, going by the extension
 * of its path inside the lesson file, which is how it was named when it was
 * taken in. `null` for a file that is not one of the types a picture can be,
 * as a newer build's might be: it is kept, and not drawn.
 */
export function pictureMediaType(path: string): string | null {
  const extension = path.slice(path.lastIndexOf('.') + 1);
  return Object.hasOwn(MEDIA_TYPES, extension) ? MEDIA_TYPES[extension as PictureType] : null;
}

/** True if the bytes begin with these, from `at`. */
function startsWith(bytes: Uint8Array, start: readonly number[], at = 0): boolean {
  return bytes.length >= at + start.length && start.every((byte, index) => bytes[at + index] === byte);
}

const codes = (letters: string): number[] => [...letters].map((letter) => letter.charCodeAt(0));

const PNG = [0x89, ...codes('PNG'), 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const GIFS = [codes('GIF87a'), codes('GIF89a')];
const RIFF = codes('RIFF');
const WEBP = codes('WEBP');

/** How much of a file is read as text to see whether it is an SVG. What comes before the `svg` element is short. */
const SVG_HEAD = 64 * 1024;

/**
 * An SVG is text: an `svg` element, after nothing but what may come before
 * the first element of an XML file: a byte order mark, an XML declaration,
 * comments and a DOCTYPE.
 */
const SVG_START = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE\s[^>[]*(?:\[[\s\S]*?\]\s*)?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?=[\s>/])/i;

/**
 * The type of picture a file is, judged by what is in it and not by what it
 * is called, or `null` if it is not one a picture can be. A file is taken
 * into a lesson as a picture only if this says it is one.
 */
export function pictureTypeOf(bytes: Uint8Array): PictureType | null {
  if (startsWith(bytes, PNG)) return 'png';
  if (startsWith(bytes, JPEG)) return 'jpg';
  if (GIFS.some((start) => startsWith(bytes, start))) return 'gif';
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return 'webp';
  const head = new TextDecoder().decode(bytes.subarray(0, SVG_HEAD));
  return SVG_START.test(head) ? 'svg' : null;
}
