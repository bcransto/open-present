import type { AssetMap } from '../../../src/format';
import type { Restored, Snapshot } from '../../../src/storage/autosave';

/**
 * Stand-ins for what the browser gives a window of a Mac: handles to its files, and the storage a lesson is
 * kept in between one loading of the page and the next. They are as the browser's are in the one way that
 * matters to saving: a file is never given by the same handle twice.
 */

/** A file on the Mac. It is the file itself: handles to it come and go. */
export interface MacFile {
  readonly name: string;
}

/** What a stand-in handle does with the file it is of. */
export interface Disk {
  /** Replaces what is in a file. It ends when the test says, as a slow disk does. */
  written(file: MacFile, bytes: Uint8Array): Promise<void>;
  /** What is in a file. */
  read(file: MacFile): Uint8Array;
}

type Handle = FileSystemFileHandle & { readonly file: MacFile; again(): FileSystemFileHandle };

/**
 * A handle to a file: a new one each time, as the browser gives. Only `isSameEntry` says that two are of one
 * file. The app may always change the file, without the teacher being asked.
 */
export function handleTo(file: MacFile, disk: Disk): FileSystemFileHandle {
  const handle = {
    kind: 'file',
    name: file.name,
    file,
    again: () => handleTo(file, disk),
    isSameEntry: async (other: Handle) => other.file === file,
    queryPermission: async () => 'granted',
    getFile: async () => ({ arrayBuffer: async () => disk.read(file).slice().buffer }),
    createWritable: async () => {
      let held: Uint8Array = new Uint8Array();
      return { write: async (bytes: Uint8Array) => void (held = bytes), close: () => disk.written(file, held), abort: async () => {} };
    },
  };
  return handle as unknown as FileSystemFileHandle;
}

/** The file a handle is of. */
export const fileOf = (handle: FileSystemFileHandle): MacFile => (handle as Handle).file;

/** What the browser stores of this window's lesson. A test begins with none. */
export const browser: { stored: { snapshot: Snapshot; assets: AssetMap } | null } = { stored: null };

/**
 * The browser's storage, in place of `Autosave`: one window's lesson, held here and nowhere else. What it
 * gives back is as it was stored, but for the file's handle, which is another handle to the same file, as what
 * comes out of the browser's storage is.
 */
export class Autosave {
  static async start(): Promise<Autosave> {
    return new Autosave();
  }

  get restored(): Restored | null {
    const kept = browser.stored;
    if (!kept) return null;
    const handle = kept.snapshot.handle && (kept.snapshot.handle as Handle).again();
    return { snapshot: { ...kept.snapshot, handle }, assets: kept.assets, leftByAnother: false };
  }

  async save(snapshot: Omit<Snapshot, 'assetPaths' | 'updatedAt'>, assets: AssetMap): Promise<void> {
    browser.stored = { snapshot: { ...snapshot, assetPaths: [], updatedAt: 0 }, assets };
  }

  async clear(): Promise<void> {
    browser.stored = null;
  }
}

/** An error written for the teacher, as the disk's and an add-on's are: what happened, and what they can do about it. */
export const forTeacher = (message: string, advice: string): Error => Object.assign(new Error(message), { advice });
