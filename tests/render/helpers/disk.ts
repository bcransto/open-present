import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Chrome's Open and Save windows cannot be driven from a test, so they are
 * replaced with stand-ins that choose a file in the browser's private file
 * system. Everything after the choice is the app's real code on real file
 * handles: reading, asking permission, writing. The one thing added to those
 * is a count of the writes that have finished, so that a test can wait for a
 * save to be over before it reads the file: see `saveToDisk`.
 *
 * The window for choosing the library's folder is stood in for the same way:
 * it chooses a folder in the private file system, and the app then lists,
 * reads, writes and deletes real files in it. A folder there is always
 * allowed, which a folder on the Mac is not after Chrome is restarted. So
 * what Chrome says about a folder, and what the teacher answers when asked
 * to allow one, are stood in for too: see `folderAccess`.
 *
 * Call before the page is loaded. The stand-ins are put back on every reload.
 */
export async function fakeDisk(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const disk = {
      /** The name the Save window "chooses". Left unset, it takes the suggested name. */
      saveAs: null as string | null,
      /** The file the Open window "chooses". */
      open: null as string | null,
      /** The folder the window for choosing one "chooses", by its name. */
      folder: null as string | null,
      /** True makes any of the windows close without a choice. */
      cancel: false,
      /**
       * What Chrome says when asked whether a folder may be used. A test that
       * reloads the window says how it is to stand afterwards with
       * `folderAccessAfterReload`, as it stands after Chrome is restarted.
       */
      folderAccess: (localStorage.getItem('__folderAccess') ?? 'granted') as 'granted' | 'prompt' | 'denied',
      /** What the teacher answers when asked to allow a folder. */
      folderAnswer: 'granted' as 'granted' | 'denied',
      /** Each time the teacher was asked to allow a folder, and whether that came of a click or a key, as Chrome requires. */
      asked: [] as Array<{ fromAClick: boolean }>,
      /** True makes the next reading of a file wait until `release` is called: see `holdNextRead`. */
      holdNextRead: false,
      /** True while a reading of a file is being made to wait. */
      holding: false,
      release: (): void => {},
      calls: [] as Array<{ window: 'open' | 'save' | 'folder'; suggestedName?: string }>,
      /** How many times a file has been written and closed since the page loaded. */
      writesFinished: 0,
    };
    // A write is finished when its stream has closed, which is when Chrome has swapped the new file in.
    const createWritable = FileSystemFileHandle.prototype.createWritable;
    FileSystemFileHandle.prototype.createWritable = async function (...options) {
      const stream = await createWritable.apply(this, options);
      const close = stream.close.bind(stream);
      stream.close = async () => {
        await close();
        disk.writesFinished += 1;
      };
      return stream;
    };
    // A reading of a file can be made to wait, so that a test can see what the app shows meanwhile.
    const getFile = FileSystemFileHandle.prototype.getFile;
    FileSystemFileHandle.prototype.getFile = async function () {
      if (disk.holdNextRead) {
        disk.holdNextRead = false;
        disk.holding = true;
        await new Promise<void>((resolve) => (disk.release = resolve));
        disk.holding = false;
      }
      return getFile.call(this);
    };
    Object.assign(FileSystemDirectoryHandle.prototype, {
      queryPermission: async () => disk.folderAccess,
      requestPermission: async () => {
        disk.asked.push({ fromAClick: navigator.userActivation.isActive });
        disk.folderAccess = disk.folderAnswer;
        return disk.folderAccess;
      },
    });
    const root = (): Promise<FileSystemDirectoryHandle> => navigator.storage.getDirectory();
    const closed = (): DOMException => new DOMException('The user aborted a request.', 'AbortError');

    Object.assign(window, {
      __disk: disk,
      showSaveFilePicker: async (options?: { suggestedName?: string }) => {
        disk.calls.push({ window: 'save', suggestedName: options?.suggestedName });
        if (disk.cancel) throw closed();
        const name = disk.saveAs ?? options?.suggestedName ?? 'lesson.op';
        return (await root()).getFileHandle(name, { create: true });
      },
      showOpenFilePicker: async () => {
        disk.calls.push({ window: 'open' });
        if (disk.cancel || !disk.open) throw closed();
        return [await (await root()).getFileHandle(disk.open)];
      },
      showDirectoryPicker: async () => {
        disk.calls.push({ window: 'folder' });
        if (disk.cancel || !disk.folder) throw closed();
        // Choosing a folder in Chrome's own window is what allows it.
        disk.folderAccess = 'granted';
        return (await root()).getDirectoryHandle(disk.folder, { create: true });
      },
    });
  });
}

type FolderAccess = 'granted' | 'prompt' | 'denied';

interface DiskState {
  saveAs: string | null;
  open: string | null;
  folder: string | null;
  cancel: boolean;
  folderAccess: FolderAccess;
  folderAnswer: 'granted' | 'denied';
  asked: Array<{ fromAClick: boolean }>;
  holdNextRead: boolean;
  holding: boolean;
  release: () => void;
  calls: Array<{ window: 'open' | 'save' | 'folder'; suggestedName?: string }>;
  writesFinished: number;
}

/**
 * Says what the next Open, Save or folder window should "choose", what
 * Chrome says about a folder, or what the teacher answers when asked to allow one.
 */
export async function setDisk(page: Page, change: Partial<Omit<DiskState, 'calls' | 'asked' | 'writesFinished' | 'holding' | 'release'>>): Promise<void> {
  await page.evaluate((next) => {
    Object.assign((window as unknown as { __disk: DiskState }).__disk, next);
  }, change);
}

/** The Open and Save windows shown since the page loaded, in order. */
export async function diskCalls(page: Page): Promise<DiskState['calls']> {
  return page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.calls);
}

/**
 * Makes the next reading of a file on the stand-in disk wait, as a slow
 * disk would, until `releaseRead`. Resolves at once: `readIsHeld` says when
 * something has come to read and is waiting.
 */
export async function holdNextRead(page: Page): Promise<void> {
  await setDisk(page, { holdNextRead: true });
}

/** True while a reading of a file is being made to wait. */
export const readIsHeld = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.holding);

/** Lets the reading that was made to wait go on. */
export async function releaseRead(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.release());
}

/** Each time the teacher has been asked to allow a folder since the page loaded, and whether that came of a click or a key. */
export async function folderQuestions(page: Page): Promise<DiskState['asked']> {
  return page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.asked);
}

/**
 * Says what Chrome will say about a folder once the window has been loaded
 * again: `prompt` is how a folder on the Mac stands after Chrome is restarted.
 */
export async function folderAccessAfterReload(page: Page, access: FolderAccess): Promise<void> {
  await page.evaluate((next) => localStorage.setItem('__folderAccess', next), access);
}

/** The names of the files in a folder on the stand-in disk, in order, or `null` if there is no such folder. */
export async function folderFiles(page: Page, folder: string): Promise<string[] | null> {
  return page.evaluate(async (folderName) => {
    try {
      const names: string[] = [];
      const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle(folderName);
      for await (const name of (handle as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
      return names.sort();
    } catch {
      return null;
    }
  }, folder);
}

/** The bytes of a file in a folder on the stand-in disk, or `null` if it is not there. */
export async function readFolderFile(page: Page, folder: string, name: string): Promise<Uint8Array | null> {
  const bytes = await page.evaluate(
    async ([folderName, fileName]) => {
      try {
        const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle(folderName!);
        const file = await (await handle.getFileHandle(fileName!)).getFile();
        return Array.from(new Uint8Array(await file.arrayBuffer()));
      } catch {
        return null;
      }
    },
    [folder, name] as const,
  );
  return bytes && new Uint8Array(bytes);
}

/** Puts a file in a folder on the stand-in disk, as saving one there from Finder or another app would. The folder is made if it is not there. */
export async function writeFolderFile(page: Page, folder: string, name: string, bytes: Uint8Array): Promise<void> {
  await page.evaluate(
    async ([folderName, fileName, data]) => {
      const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle(folderName as string, { create: true });
      const writable = await (await handle.getFileHandle(fileName as string, { create: true })).createWritable();
      await writable.write(new Uint8Array(data as number[]));
      await writable.close();
    },
    [folder, name, Array.from(bytes)] as const,
  );
}

/** Takes a file out of a folder on the stand-in disk, or with no name the folder itself and all that is in it, as Finder would. */
export async function removeFromFolder(page: Page, folder: string, name?: string): Promise<void> {
  await page.evaluate(
    async ([folderName, fileName]) => {
      const root = await navigator.storage.getDirectory();
      if (fileName === undefined) await root.removeEntry(folderName!, { recursive: true });
      else await (await root.getDirectoryHandle(folderName!)).removeEntry(fileName);
    },
    [folder, name] as const,
  );
}

/**
 * Saves the lesson in the window with ⌘S, to the file it already has, and
 * resolves once that save is over: the file has been written and closed, and
 * the app shows the lesson as saved.
 *
 * It waits for the write itself, not only for the top bar to stop saying
 * "Edited". A lesson with no changes does not say "Edited" to begin with, yet
 * ⌘S still writes its file again. Chrome swaps the new file in when the write
 * closes, and for that moment the file cannot be read: it is not there, or a
 * reading of it already begun is refused. A test that read it then got no
 * file at all. So a file is read only after the write that ⌘S started has closed.
 */
export async function saveToDisk(page: Page): Promise<void> {
  const finished = (): Promise<number> => page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.writesFinished);
  const before = await finished();
  await page.keyboard.press('Meta+s');
  await expect.poll(finished, 'the save has been written and closed').toBeGreaterThan(before);
  await expect(page.locator('header .state')).toHaveCount(0);
}

/**
 * The bytes of a file on the stand-in disk, or `null` if there is no such
 * file, or it cannot be read at this moment because a save is swapping it in.
 */
export async function readDiskFile(page: Page, name: string): Promise<Uint8Array | null> {
  const bytes = await page.evaluate(async (fileName) => {
    try {
      const root = await navigator.storage.getDirectory();
      const file = await (await root.getFileHandle(fileName)).getFile();
      return Array.from(new Uint8Array(await file.arrayBuffer()));
    } catch {
      return null;
    }
  }, name);
  return bytes && new Uint8Array(bytes);
}

/** Puts a file on the stand-in disk. */
export async function writeDiskFile(page: Page, name: string, bytes: Uint8Array): Promise<void> {
  await page.evaluate(
    async ([fileName, data]) => {
      const root = await navigator.storage.getDirectory();
      const handle = await root.getFileHandle(fileName as string, { create: true });
      const writable = await handle.createWritable();
      await writable.write(new Uint8Array(data as number[]));
      await writable.close();
    },
    [name, Array.from(bytes)] as const,
  );
}

export interface StoredCopy {
  lessonJson: string;
  assetPaths: string[];
  fileName: string | null;
  dirty: boolean;
  pageIndex: number;
  /** Whether the lesson was being taught when it was stored. */
  teaching: boolean;
  /** What the lesson says of where it is kept, when that is a place of an add-on's, or `null`. */
  elsewhere: { by: string; where: unknown } | null;
}

/** The lessons the app has stored in the browser for recovery, one for each window. */
export async function storedCopies(page: Page): Promise<StoredCopy[]> {
  return page.evaluate(
    () =>
      new Promise<StoredCopy[]>((resolve) => {
        const opening = indexedDB.open('openpresent');
        opening.onerror = () => resolve([]);
        opening.onsuccess = () => {
          const database = opening.result;
          if (!database.objectStoreNames.contains('slots')) {
            database.close();
            resolve([]);
            return;
          }
          const reading = database.transaction('slots').objectStore('slots').getAll();
          reading.onerror = () => resolve([]);
          reading.onsuccess = () => {
            database.close();
            resolve(
              (reading.result as StoredCopy[]).map((slot) => ({
                lessonJson: slot.lessonJson,
                assetPaths: slot.assetPaths,
                fileName: slot.fileName,
                dirty: slot.dirty,
                pageIndex: slot.pageIndex,
                teaching: slot.teaching,
                elsewhere: slot.elsewhere ?? null,
              })),
            );
          };
        };
      }),
  );
}
