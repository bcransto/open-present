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

/**
 * Characters a file name cannot hold on macOS or Windows; control characters
 * and the line and paragraph separators; and characters that cannot be seen
 * or that turn the text around, with which one name could be made to look
 * like another: the zero-width space, the word joiner and the invisible
 * operators beside it, the soft hyphen, the Mongolian vowel separator, the
 * byte order mark, and the marks, embeddings, overrides and isolates that
 * set which way text runs.
 *
 * The zero-width joiner and non-joiner and the tag characters cannot be seen
 * either, but they are kept: a picture made of others, a flag such as
 * Scotland's, and words in Persian or Devanagari are written with them, and
 * come apart without them.
 */
const NOT_FOR_FILE_NAMES = /[/\\:*?"<>|\p{Cc}\p{Zl}\p{Zp}\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/gu;

/**
 * A name as a file can have it: a dash for each character a file name cannot
 * hold, and no dot at the front, which would hide the file. It can come out
 * empty.
 */
export function forFileName(name: string): string {
  return name.replace(NOT_FOR_FILE_NAMES, '-').trim().replace(/^\.+/, '');
}

/** A file name to suggest for a lesson: `Energy Transfer` gives `Energy Transfer.op`. */
export function fileNameFor(title: string): string {
  return `${forFileName(title) || 'Untitled Lesson'}${LESSON_EXTENSION}`;
}
