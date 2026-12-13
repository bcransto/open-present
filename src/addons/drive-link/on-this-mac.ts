/**
 * A Drive file in the Google Drive folder on this Mac.
 *
 * Google Drive for desktop keeps My Drive as a folder on the Mac, with the
 * same folders and names as in Drive. So the path Drive gives for a file
 * (`drive.ts`) is followed down from the My Drive folder the teacher chose.
 *
 * It uses only a folder's `getDirectoryHandle` and `getFileHandle`, so the
 * unit tests can give it folders of their own.
 */

/** As much of a folder as is used here, holding files `F`: Chrome's `FileSystemFileHandle`. */
export interface Folder<F> {
  name: string;
  getDirectoryHandle(name: string): Promise<Folder<F>>;
  getFileHandle(name: string): Promise<F>;
}

/** The file, or the first name on its path that is not in the folder. */
export type Found<F> = { kind: 'file'; handle: F } | { kind: 'missing'; name: string; folders: string[] };

/**
 * Follows a path down from a folder to a file.
 *
 * @param path the folders in turn, the last being the file's own name
 */
export async function findOnThisMac<F>(top: Folder<F>, path: readonly string[]): Promise<Found<F>> {
  let folder = top;
  const passed: string[] = [];
  for (const [index, name] of path.entries()) {
    try {
      if (index === path.length - 1) return { kind: 'file', handle: await folder.getFileHandle(name) };
      folder = await folder.getDirectoryHandle(name);
      passed.push(name);
    } catch (error) {
      // Not there, or there as the other kind: a file where a folder was looked for, or the other way round.
      if (error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'TypeMismatchError')) {
        return { kind: 'missing', name, folders: passed };
      }
      throw error;
    }
  }
  return { kind: 'missing', name: '', folders: passed };
}

/** Whether a name is a lesson's, as Drive gives it. */
export function isLesson(name: string): boolean {
  return /\.op$/i.test(name);
}
