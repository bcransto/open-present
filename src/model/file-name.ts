/** The extension of a lesson file, with its dot. */
export const LESSON_EXTENSION = '.op';

/** Characters a file name cannot hold on macOS or Windows, and control characters. */
const NOT_FOR_FILE_NAMES = /[/\\:*?"<>|\u0000-\u001f]/g;

/** A file name to suggest for a lesson: `Energy Transfer` gives `Energy Transfer.op`. */
export function fileNameFor(title: string): string {
  const name = title.replace(NOT_FOR_FILE_NAMES, '-').trim().replace(/^\.+/, '');
  return `${name || 'Untitled Lesson'}${LESSON_EXTENSION}`;
}
