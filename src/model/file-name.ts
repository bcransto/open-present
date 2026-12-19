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
 * Characters a file name cannot hold on macOS or Windows; control characters;
 * and characters that cannot be seen or that turn the text around, such as a
 * zero-width space or a right-to-left override, with which one name could be
 * made to look like another.
 */
const NOT_FOR_FILE_NAMES = /[/\\:*?"<>|\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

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
