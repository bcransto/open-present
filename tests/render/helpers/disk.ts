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
 * Call before the page is loaded. The stand-ins are put back on every reload.
 */
export async function fakeDisk(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const disk = {
      /** The name the Save window "chooses". Left unset, it takes the suggested name. */
      saveAs: null as string | null,
      /** The file the Open window "chooses". */
      open: null as string | null,
      /** True makes either window close without a choice. */
      cancel: false,
      calls: [] as Array<{ window: 'open' | 'save'; suggestedName?: string }>,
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
    });
  });
}

interface DiskState {
  saveAs: string | null;
  open: string | null;
  cancel: boolean;
  calls: Array<{ window: 'open' | 'save'; suggestedName?: string }>;
  writesFinished: number;
}

/** Says what the next Open or Save window should "choose". */
export async function setDisk(page: Page, change: Partial<Omit<DiskState, 'calls' | 'writesFinished'>>): Promise<void> {
  await page.evaluate((next) => {
    Object.assign((window as unknown as { __disk: DiskState }).__disk, next);
  }, change);
}

/** The Open and Save windows shown since the page loaded, in order. */
export async function diskCalls(page: Page): Promise<DiskState['calls']> {
  return page.evaluate(() => (window as unknown as { __disk: DiskState }).__disk.calls);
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
              })),
            );
          };
        };
      }),
  );
}
