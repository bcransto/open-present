/**
 * The types of file a picture can be. Each is kept in the lesson file under
 * its own name here as its extension: `assets/<sha256>.png`.
 */
export const PICTURE_TYPES = ['png', 'jpg', 'webp', 'gif', 'svg'] as const;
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
