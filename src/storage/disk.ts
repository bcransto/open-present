/**
 * Lesson files on the Mac's own disk, through Chrome's File System Access API.
 * The teacher picks a file once. After that the app can save back to the same
 * file without asking where.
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
interface WithPickers {
  showOpenFilePicker?(options: PickerOptions): Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?(options: PickerOptions): Promise<FileSystemFileHandle>;
}
type Permission = 'granted' | 'denied' | 'prompt';
interface WithPermission {
  queryPermission?(descriptor: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission?(descriptor: { mode: 'readwrite' }): Promise<Permission>;
}

/** Disk access failed for a reason worth telling the teacher. `message` is fit to show. */
export class DiskError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'DiskError';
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

/** Shows the Open window. Resolves to `null` if it is closed without a choice. */
export async function chooseFileToOpen(): Promise<FileSystemFileHandle | null> {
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

/**
 * Shows the Save window. Resolves to `null` if it is closed without a choice.
 *
 * @param near a file to start beside, so Save As opens in the lesson's own folder
 */
export async function chooseWhereToSave(
  suggestedName: string,
  near?: FileSystemFileHandle | null,
): Promise<FileSystemFileHandle | null> {
  const show = pickers().showSaveFilePicker;
  if (!show) throw needChrome();
  try {
    return await show.call(window, { types: LESSON_FILES, suggestedName, startIn: near ?? 'documents' });
  } catch (error) {
    if (wasCancelled(error)) return null;
    throw error;
  }
}

export async function readFile(handle: FileSystemFileHandle): Promise<Uint8Array> {
  try {
    const file = await handle.getFile();
    return new Uint8Array(await file.arrayBuffer());
  } catch (error) {
    throw new DiskError(`“${handle.name}” could not be read. It may have been moved or deleted.`, error);
  }
}

/**
 * Replaces a file's contents. Chrome writes to a temporary file and swaps it
 * in at the end, so a failed save leaves the old file as it was.
 *
 * After Chrome has been restarted it asks the teacher to allow changes to the
 * file again. That question can only be asked in response to a click or a key.
 */
export async function writeFile(handle: FileSystemFileHandle, bytes: Uint8Array): Promise<void> {
  const guarded = handle as FileSystemFileHandle & WithPermission;
  if (guarded.queryPermission && (await guarded.queryPermission({ mode: 'readwrite' })) !== 'granted') {
    const answer = await guarded.requestPermission?.({ mode: 'readwrite' });
    if (answer !== 'granted') {
      throw new DiskError(`OpenPresent was not allowed to change “${handle.name}”. Use Save As to save a copy.`);
    }
  }

  let writable: FileSystemWritableFileStream | undefined;
  try {
    writable = await handle.createWritable();
    await writable.write(bytes as Uint8Array<ArrayBuffer>);
    await writable.close();
  } catch (error) {
    await writable?.abort().catch(() => {});
    throw new DiskError(`“${handle.name}” could not be saved. Use Save As to save a copy somewhere else.`, error);
  }
}
