/** The extension of a lesson file, with its dot. */
export const LESSON_EXTENSION = '.op';

/**
 * True if a file of this name is a lesson file, by its ending, in capitals or
 * not: a Mac takes `Energy.OP` and `Energy.op` for one name. The library asks
 * this of a file in its folder, and the command line tool of the name it is
 * told to save a lesson under.
 */
export function isLessonFileName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith(LESSON_EXTENSION);
}

/** A lesson file's name without its ending, and any other name as it is: `Energy.OP` gives `Energy`. */
export function withoutLessonExtension(fileName: string): string {
  return isLessonFileName(fileName) ? fileName.slice(0, -LESSON_EXTENSION.length) : fileName;
}

/**
 * Characters a file name cannot hold on macOS or Windows; control characters
 * and the line and paragraph separators; and characters that cannot be seen
 * or that turn the text around, with which one name could be made to look
 * like another, or carry words nobody sees: the zero-width space, the word
 * joiner and the invisible operators beside it, the soft hyphen, the
 * Mongolian vowel separator, the byte order mark, the deprecated format
 * characters, the interlinear annotation characters, the Hangul fillers, the
 * tags, and the marks, embeddings, overrides and isolates that set which way
 * text runs.
 *
 * The zero-width joiner and non-joiner cannot be seen either, but they are
 * kept: a picture made of others and words in Persian or Devanagari are
 * written with them, and come apart without them. Tags are kept only in a
 * flag, such as Scotland's, which is a black flag, the tags that spell where
 * it is, and the tag that ends them.
 */
const NOT_FOR_FILE_NAMES =
  /(\u{1f3f4}[\u{e0020}-\u{e007e}]+\u{e007f})|[/\\:*?"<>|\p{Cc}\p{Zl}\p{Zp}\u200b\u2060-\u2064\u00ad\u180e\ufeff\u206a-\u206f\ufff9-\ufffb\u115f\u1160\u3164\uffa0\u{e0000}-\u{e007f}\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/gu;

/**
 * A name as a file can have it: a dash for each character a file name cannot
 * hold, and no dot at the front, which would hide the file. It can come out
 * empty.
 */
export function forFileName(name: string): string {
  return name
    .replace(NOT_FOR_FILE_NAMES, (_found, flag: string | undefined) => flag ?? '-')
    .trim()
    .replace(/^\.+/, '');
}

/** A file name to suggest for a lesson: `Energy Transfer` gives `Energy Transfer.op`. */
export function fileNameFor(title: string): string {
  return `${forFileName(title) || 'Untitled Lesson'}${LESSON_EXTENSION}`;
}
