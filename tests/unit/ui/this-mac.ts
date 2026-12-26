import type { AssetMap } from '../../../src/format';
import type * as Blank from '../../../src/model/blank';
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

interface Stored {
  snapshot: Snapshot;
  assets: AssetMap;
}
/** What the browser stores of this window's lesson, and of the lessons left for a window opened plainly, the last left last. A test begins with none. */
export const browser: { stored: Stored | null; left: Stored[] } = { stored: null, left: [] };

/**
 * The browser's storage, in place of `Autosave`: one window's lesson, and those it left when a new one was
 * begun, held here and nowhere else. What it gives back is as it was stored, but for the file's handle, which
 * is another handle to the same file, as what comes out of the browser's storage is.
 */
export class Autosave {
  readonly restored: Restored | null;
  #left: Stored | null = null;

  private constructor(leftBehind: boolean) {
    const kept = browser.stored;
    const handle = (kept?.snapshot.handle as Handle | null | undefined)?.again() ?? null;
    this.restored = kept && { snapshot: { ...kept.snapshot, handle }, assets: kept.assets, leftBehind };
  }

  static async start(adopts: (left: Snapshot, window: { afresh: boolean }) => boolean): Promise<Autosave> {
    if (browser.stored) return new Autosave(false);
    const taken = [...browser.left].reverse().find((one) => adopts(one.snapshot, { afresh: false })) ?? null;
    browser.stored = taken;
    browser.left = browser.left.filter((one) => one !== taken);
    return new Autosave(taken !== null);
  }

  async save(snapshot: Omit<Snapshot, 'assetPaths' | 'updatedAt'>, assets: AssetMap): Promise<void> {
    browser.stored = { snapshot: { ...snapshot, assetPaths: [], updatedAt: 0 }, assets };
    browser.left = browser.left.filter((one) => one !== this.#left);
  }

  async clear(): Promise<void> {
    browser.stored = null;
  }

  async leave(): Promise<void> {
    this.#left = browser.stored;
    if (browser.stored) browser.left.push(browser.stored);
    browser.stored = null;
  }
}

/** The mark a blank lesson is made with: its page's id. Every blank lesson the app makes has the same one, and a test must tell them apart. */
export const blank = { mark: 'p1' };
/** The app's own making of a blank lesson, with that mark on what it makes: in place of `src/model/blank.ts`. */
export const marked = (own: typeof Blank): typeof Blank => ({
  ...own,
  blankLesson: () => {
    const made = own.blankLesson();
    return { ...made, lesson: { ...made.lesson, pages: made.lesson.pages.map((page) => ({ ...page, id: blank.mark })) } };
  },
});

/** An error written for the teacher, as the disk's and an add-on's are: what happened, and what they can do about it. */
export const forTeacher = (message: string, advice: string, more: { by?: object; onceGone?: string } = {}): Error => Object.assign(new Error(message), { advice, ...more });
