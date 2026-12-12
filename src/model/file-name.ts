/** The extension of a lesson file, with its dot. */
export const LESSON_EXTENSION = '.op';

/** Characters a file name cannot hold on macOS or Windows, and control characters. */
const NOT_FOR_FILE_NAMES = /[/\\:*?"<>|\u0000-\u001f]/g;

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
