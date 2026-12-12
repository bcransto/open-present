import { fileForItem, isItemFile, itemFileName, itemNameOf, readLibraryItem, takenAs } from '../model';
import type { ItemRead, Named } from '../model';

/**
 * The library folder: a folder on the Mac that the teacher chose, with one
 * lesson file in it for each item. It is in Finder and in backups, and
 * anything can add to it by putting a lesson file there.
 *
 * This lists the folder and saves, removes and renames an item in it. What
 * an item is, and what its file is called, are the model's to say: see
 * `model/library`. Choosing the folder and being allowed to use it are in
 * `disk`, and remembering it is in `kept-folder`.
 *
 * Nothing here names the browser's own folder type. It asks for as much of a
 * folder as it uses, which Chrome's folder gives, and so can a stand-in.
 */

/** As much of a file in the folder as the library uses. */
export interface LibraryFile {
  getFile(): Promise<{ readonly lastModified: number; readonly size: number; arrayBuffer(): Promise<ArrayBuffer> }>;
  /** A write takes the file's place only when it is closed, so one that fails leaves the file as it was. */
  createWritable(): Promise<{ write(data: Uint8Array<ArrayBuffer>): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>;
}

/** As much of a folder as the library uses. */
export interface LibraryFolder {
  readonly name: string;
  values(): AsyncIterable<{ readonly kind: string; readonly name: string }>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<LibraryFile>;
  removeEntry(name: string): Promise<void>;
}

/** The library folder could not be used, for a reason worth telling the teacher. `message` is fit to show. */
export class LibraryError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'LibraryError';
  }
}

/** One lesson file in the library folder. */
export interface LibraryEntry {
  fileName: string;
  /** The item's name: its file's, without the ending. */
  name: string;
  /** The item the file holds, or why it holds none. */
  read: ItemRead;
  /**
   * When the file was last changed and how big it is, which say whether it
   * has to be read again. `null` for a file that could not be read: that is
   * tried again on every look, since what was in the way may have gone, as
   * when a file kept in the cloud has come down.
   */
  stamp: { lastModified: number; size: number } | null;
}

/** True for what a folder says when a file or the folder itself is not there. */
function isMissing(error: unknown): boolean {
  return error instanceof Error && error.name === 'NotFoundError';
}

/** The names of the files in a folder, as they are written there. */
async function fileNamesIn(folder: LibraryFolder): Promise<string[]> {
  const names: string[] = [];
  for await (const entry of folder.values()) if (entry.kind === 'file') names.push(entry.name);
  return names;
}

/**
 * The lesson files in the library folder, in order of their names, each
 * read as an item. One that is no item is listed all the same, with the
 * reason, so that a file seen in Finder is not silently missing here. What
 * is not a lesson file by its name is passed over: see `isItemFile`.
 *
 * @param before what the folder was last found to hold. A file that has not
 *   changed since is not read again, and its entry is the very one given.
 * @throws LibraryError if the folder cannot be read: it has been moved or deleted
 */
export async function listLibrary(folder: LibraryFolder, before: readonly LibraryEntry[] = []): Promise<LibraryEntry[]> {
  const known = new Map(before.map((entry) => [entry.fileName, entry]));
  let fileNames: string[];
  try {
    fileNames = (await fileNamesIn(folder)).filter(isItemFile);
  } catch (error) {
    throw new LibraryError(`The folder “${folder.name}” could not be read. It may have been moved or deleted.`, error);
  }

  const entries: LibraryEntry[] = [];
  for (const fileName of fileNames) {
    /** One file that cannot be opened or read is one entry that says so. The rest of the folder is still shown. */
    const unread = (): LibraryEntry => ({ fileName, name: itemNameOf(fileName), read: { ok: false, why: 'It could not be read.' }, stamp: null });
    let file;
    try {
      file = await (await folder.getFileHandle(fileName)).getFile();
    } catch (error) {
      // Taken away since the folder was listed: it is not there to show.
      if (!isMissing(error)) entries.push(unread());
      continue;
    }
    const stamp = { lastModified: file.lastModified, size: file.size };
    const same = known.get(fileName);
    if (same?.stamp && same.stamp.lastModified === stamp.lastModified && same.stamp.size === stamp.size) {
      entries.push(same);
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      entries.push(unread());
      continue;
    }
    entries.push({ fileName, name: itemNameOf(fileName), read: readLibraryItem(bytes), stamp });
  }
  // As Finder orders names: capitals and small letters together, and 2 before 10.
  return entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

/**
 * What the folder itself has under a name: a file, nothing, or something
 * that is no file, which is a folder inside it. The folder is asked, and
 * not its listing, because a disk decides for itself which names are one:
 * a Mac's holds two that differ in their capitals to be the same file, and
 * may fold together others that look different here.
 */
async function heldAs(folder: LibraryFolder, fileName: string): Promise<'file' | 'nothing' | 'not-a-file'> {
  try {
    await folder.getFileHandle(fileName);
    return 'file';
  } catch (error) {
    if (isMissing(error)) return 'nothing';
    if (error instanceof Error && error.name === 'TypeMismatchError') return 'not-a-file';
    // A name the folder will not have for a file at all. Chrome keeps some from a folder on disk, and says so this way.
    if (error instanceof TypeError) {
      throw new LibraryError(`Chrome will not make a file called “${fileName}” in the library’s folder. Give the item another name.`, error);
    }
    throw error;
  }
}

/**
 * Writes a file in the folder. One that this made, and then could not
 * write, is not left behind empty. Nothing else is ever removed: so
 * whoever calls says whether the folder had nothing of that name, having
 * asked it.
 */
async function write(folder: LibraryFolder, fileName: string, bytes: Uint8Array, madeHere: boolean): Promise<void> {
  let writable: Awaited<ReturnType<LibraryFile['createWritable']>> | undefined;
  let made = false;
  try {
    const file = await folder.getFileHandle(fileName, { create: true });
    made = madeHere;
    writable = await file.createWritable();
    await writable.write(bytes as Uint8Array<ArrayBuffer>);
    await writable.close();
  } catch (error) {
    await writable?.abort().catch(() => {});
    if (made) await folder.removeEntry(fileName).catch(() => {});
    throw error;
  }
}

/**
 * Saves an item to the library folder, as a file of its name. Which file
 * that is, and that an item of the same name is not written over unless
 * that is asked for, are the model's to say: see `fileForItem`. The folder
 * is then asked whether it has anything of that name itself, which is
 * `taken` too: see `heldAs`.
 *
 * @param bytes the item as a lesson file
 * @param ifTaken `replace` to write over an item of the same name
 * @throws LibraryError if the file cannot be written. What was there before is then as it was.
 */
export async function saveToLibrary(folder: LibraryFolder, name: string, bytes: Uint8Array, ifTaken: 'refuse' | 'replace' = 'refuse'): Promise<Named> {
  const shown = itemNameOf(itemFileName(name) ?? name);
  let inTheWay: string | null = null;
  try {
    const named = fileForItem(await fileNamesIn(folder), name, ifTaken);
    if (!named.ok) return named;
    // The listing found no other item of the name. The folder has the last word on whether the name is free.
    const held = await heldAs(folder, named.fileName);
    if (held === 'not-a-file') inTheWay = named.fileName;
    else if (held === 'file' && ifTaken === 'refuse') return { ok: false, why: 'taken', fileName: named.fileName };
    else {
      await write(folder, named.fileName, bytes, held === 'nothing');
      return named;
    }
  } catch (error) {
    if (error instanceof LibraryError) throw error;
    throw new LibraryError(`“${shown}” could not be saved to the library.`, error);
  }
  throw new LibraryError(`“${shown}” could not be saved to the library: there is a folder called “${inTheWay}” in the way.`);
}

/**
 * Removes an item from the library folder: its file is deleted, and does
 * not go to the Trash. One that has gone already is no error.
 *
 * @throws LibraryError if the file is there and cannot be deleted
 */
export async function removeFromLibrary(folder: LibraryFolder, fileName: string): Promise<void> {
  try {
    if (!(await fileNamesIn(folder)).includes(fileName)) return;
    await folder.removeEntry(fileName);
  } catch (error) {
    throw new LibraryError(`“${itemNameOf(fileName)}” could not be removed from the library.`, error);
  }
}

/**
 * Renames an item in the library folder. Its file is written again under
 * the new name, and only then is the old one deleted, so that whatever goes
 * wrong the item is still there under one name or the other.
 *
 * A change of capitals alone is refused, as `capitals-only`: in a Mac's
 * folder the two names are one file, and deleting the old would delete the new.
 *
 * @throws LibraryError if the new file cannot be written, or the old one read or deleted
 */
export async function renameInLibrary(folder: LibraryFolder, fileName: string, newName: string): Promise<Named | { ok: false; why: 'capitals-only' }> {
  const wanted = itemFileName(newName);
  if (wanted === null) return { ok: false, why: 'no-name' };
  if (wanted === fileName) return { ok: true, fileName };
  if (takenAs([fileName], wanted) !== null) return { ok: false, why: 'capitals-only' };
  try {
    const taken = takenAs(await fileNamesIn(folder), wanted);
    if (taken !== null) return { ok: false, why: 'taken', fileName: taken };
    // The folder has the last word. If it holds the new name to be this very file, deleting the old would delete the item.
    if ((await heldAs(folder, wanted)) !== 'nothing') return { ok: false, why: 'taken', fileName: wanted };
    const file = await (await folder.getFileHandle(fileName)).getFile();
    await write(folder, wanted, new Uint8Array(await file.arrayBuffer()), true);
    await folder.removeEntry(fileName);
    return { ok: true, fileName: wanted };
  } catch (error) {
    if (error instanceof LibraryError) throw error;
    throw new LibraryError(`“${itemNameOf(fileName)}” could not be renamed.`, error);
  }
}
