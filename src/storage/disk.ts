/**
 * Lesson files on the Mac's own disk, through Chrome's File System Access API.
 * The teacher picks a file once. After that the app can save back to the same
 * file without asking where. The library's folder is picked once in the same way.
 */

/** The file kinds offered in the Open and Save windows. */
const LESSON_FILES = [
  { description: 'OpenPresent lesson', accept: { 'application/x-openpresent': ['.op'] } },
];

// TypeScript's browser types do not include the pickers or the permission
// calls yet, so they are described here.
interface PickerOptions {
  types: typeof LESSON_FILES;
  suggestedName?: string;
  startIn?: FileSystemHandle | 'documents';
  excludeAcceptAllOption?: boolean;
}
interface FolderPickerOptions {
  /** Names this use of the picker, so that Chrome opens it where it was last used for this. */
  id: string;
  mode: 'readwrite';
  startIn: 'documents';
}
interface WithPickers {
  showOpenFilePicker?(options: PickerOptions): Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?(options: PickerOptions): Promise<FileSystemFileHandle>;
  showDirectoryPicker?(options: FolderPickerOptions): Promise<FileSystemDirectoryHandle>;
}
/** Whether a file or folder may be read and changed: yes, no, or only once the teacher has been asked. */
type Permission = 'granted' | 'denied' | 'prompt';
interface WithPermission {
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<Permission>;
}

/**
 * Disk access failed for a reason worth telling the teacher. `message` is fit to show: it says what happened.
 * `advice`, if there is any, says what the teacher can do about it with the lesson, and is told only while
 * that lesson is still the one in the window.
 */
export class DiskError extends Error {
  readonly advice: string;

  constructor(message: string, more: { cause?: unknown; advice?: string } = {}) {
    super(message, { cause: more.cause });
    this.name = 'DiskError';
    this.advice = more.advice ?? '';
  }
}

const pickers = (): WithPickers => window as unknown as WithPickers;

/** Closing a picker without choosing is not an error. */
function wasCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function needChrome(): DiskError {
  return new DiskError('Opening and saving lesson files needs Google Chrome.');
}

declare const oneHandle: unique symbol;

/**
 * A file on this Mac, by the one handle this window knows it by. Only `FilesOnThisMac` gives one, and
 * everything that keeps a lesson in a file, or saves to one, takes only these: so a file's handle that has not
 * been through `FilesOnThisMac.known` cannot be where a lesson is kept, nor be written to.
 */
export type FileOnThisMac = FileSystemFileHandle & { readonly [oneHandle]: true };

/**
 * Every file on this Mac that this window has opened a lesson from, saved one to, or had one come back with.
 *
 * The browser gives a new handle each time a file is chosen, and another for a lesson that comes back with its
 * file as the window is reloaded. The rule of saving tells places apart by which handle they are: where a
 * lesson is kept, whose turn it is to save, and which save a notice is of (`src/saving/rule.ts`, P7). So this
 * is the one way a handle comes to be used for a lesson: `known` changes it for the handle the file is already
 * known by, if it is. A file is then one place, however it was reached and whichever lesson is saved to it, and
 * no two writes to it are ever under way at once.
 */
export class FilesOnThisMac {
  readonly #files: FileOnThisMac[] = [];

  /**
   * The one handle this window knows a file by.
   *
   * One file come by twice in the same moment is still known by one handle. The list is looked through as it
   * is when each of its handles is come to, not as it was when the looking began, and a handle is added in
   * the same moment that the looking for it ends. So of two lookings under way at once, the one that ends
   * later comes to the handle the other added.
   */
  async known(handle: FileSystemFileHandle): Promise<FileOnThisMac> {
    for (const one of this.#files) if (one === handle || (await handle.isSameEntry(one))) return one;
    this.#files.push(handle as FileOnThisMac);
    return handle as FileOnThisMac;
  }

  /** Shows the Open window. Resolves to `null` if it is closed without a choice. */
  async chooseToOpen(): Promise<FileOnThisMac | null> {
    const chosen = await chooseFileToOpen();
    return chosen && this.known(chosen);
  }

  /**
   * Shows the Save window. Resolves to `null` if it is closed without a choice.
   *
   * @param near a file to start beside, so Save As opens in the lesson's own folder
   */
  async chooseWhereToSave(suggestedName: string, near?: FileOnThisMac | null): Promise<FileOnThisMac | null> {
    const chosen = await chooseWhereToSave(suggestedName, near);
    return chosen && this.known(chosen);
  }
}

async function chooseFileToOpen(): Promise<FileSystemFileHandle | null> {
  const show = pickers().showOpenFilePicker;
  if (!show) throw needChrome();
  try {
    const [handle] = await show.call(window, { types: LESSON_FILES, startIn: 'documents' });
    return handle ?? null;
  } catch (error) {
    if (wasCancelled(error)) return null;
    throw error;
  }
}

async function chooseWhereToSave(suggestedName: string, near?: FileSystemFileHandle | null): Promise<FileSystemFileHandle | null> {
  const show = pickers().showSaveFilePicker;
  if (!show) throw needChrome();
  try {
    return await show.call(window, { types: LESSON_FILES, suggestedName, startIn: near ?? 'documents' });
  } catch (error) {
    if (wasCancelled(error)) return null;
    throw error;
  }
}

export async function readFile(handle: FileOnThisMac): Promise<Uint8Array> {
  try {
    const file = await handle.getFile();
    return new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    throw new DiskError(`“${handle.name}” could not be read. It may have been moved or deleted.`, { cause: error });
  }
}

/** How long a write to a file may take, in milliseconds, before the teacher is told that it is taking long. */
export const SLOW_AFTER = 10_000;

/**
 * Replaces a file's contents. Chrome writes to a temporary file and swaps it
 * in at the end, so a failed save leaves the old file as it was.
 *
 * After Chrome has been restarted it asks the teacher to allow changes to the
 * file again. That question can only be asked in response to a click or a key.
 *
 * The write is given no time limit: one that was given up could still land, and the file would then hold what
 * nothing knows of. A disk that does not answer is said instead.
 *
 * @param slow called once if the write has not ended after `SLOW_AFTER`, with words for the teacher: what is
 *   happening, and what they can do meanwhile. The time Chrome's question is open for is not counted.
 */
export async function writeFile(handle: FileOnThisMac, bytes: Uint8Array, slow: (message: string, advice: string) => void): Promise<void> {
  const guarded = handle as FileOnThisMac & WithPermission;
  if (guarded.queryPermission && (await guarded.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    const answer = await guarded.requestPermission?.({ mode: 'readwrite' });
    if (answer !== 'granted') {
      throw new DiskError(`OpenPresent was not allowed to change “${handle.name}”.`, { advice: 'Use Save As to save a copy.' });
    }
  }

  let writable: FileSystemWritableFileStream | undefined;
  const long = setTimeout(() => slow(`“${handle.name}” is taking a long time to save.`, 'Save As saves the lesson somewhere else meanwhile.'), SLOW_AFTER);
  try {
    writable = await handle.createWritable();
    await writable.write(bytes as Uint8Array<ArrayBuffer>);
    await writable.close();
  } catch (error) {
    await writable?.abort().catch(() => {});
    throw new DiskError(`“${handle.name}” could not be saved.`, { cause: error, advice: 'Use Save As to save a copy somewhere else.' });
  } finally {
    clearTimeout(long);
  }
}

/**
 * Shows the window for choosing the library's folder, and asks to be allowed
 * to change what is in it. Resolves to `null` if it is closed without a choice.
 */
export async function chooseFolder(): Promise<FileSystemDirectoryHandle | null> {
  const show = pickers().showDirectoryPicker;
  if (!show) throw new DiskError('Choosing a folder for the library needs Google Chrome.');
  try {
    return await show.call(window, { id: 'openpresent-library', mode: 'readwrite', startIn: 'documents' });
  } catch (error) {
    if (wasCancelled(error)) return null;
    throw error;
  }
}

/**
 * Whether the app may read and change a folder as things stand. After Chrome
 * has been restarted it is `prompt`: the teacher has to be asked again,
 * unless they told Chrome to allow it every time.
 */
export async function folderAccess(folder: FileSystemDirectoryHandle): Promise<Permission> {
  const guarded = folder as FileSystemDirectoryHandle & WithPermission;
  return (await guarded.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
}

/**
 * Asks the teacher to allow the app to read and change a folder, and gives
 * their answer. Chrome only puts the question in response to a click or a key.
 */
export async function askForFolder(folder: FileSystemDirectoryHandle): Promise<Permission> {
  const guarded = folder as FileSystemDirectoryHandle & WithPermission;
  return (await guarded.requestPermission?.({ mode: 'readwrite' })) ?? 'granted';
}
