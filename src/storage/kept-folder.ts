/**
 * The library's folder, remembered on this Mac: the teacher chooses it once,
 * and every window of the app finds it from then on.
 *
 * What is kept is Chrome's handle to the folder, as the autosaved copy of a
 * lesson keeps the handle to its file. A handle cannot be written as text,
 * so it is kept in the browser's database (IndexedDB) and not in local
 * storage with the rest of what is remembered. It has a database of its own.
 * The autosave's belongs to one version of its layout, and adding to that
 * would stop a window still open on the old layout from starting.
 *
 * A handle that is kept does not stay allowed. After Chrome is restarted
 * the teacher is asked again: see `folderAccess` in `disk`.
 */

const DATABASE = 'openpresent-library';
const STORE = 'kept';
const FOLDER = 'folder';

function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}

/** Opens the database, does one thing with its store, and closes it again. */
async function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore(STORE);
  };
  const database = await request(opening);
  try {
    return await request(use(database.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    database.close();
  }
}

/** The folder that was last chosen for the library, in any window on this Mac, or `null` if none has been. */
export async function keptLibraryFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await withStore<FileSystemDirectoryHandle | undefined>('readonly', (store) => store.get(FOLDER))) ?? null;
  } catch {
    // Without the browser's storage the library still works. Its folder just has to be chosen in each window.
    return null;
  }
}

/** Remembers the folder chosen for the library, for every window that looks from now on. */
export async function keepLibraryFolder(folder: FileSystemDirectoryHandle): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.put(folder, FOLDER));
  } catch {
    // Nothing to be done: it will not be remembered.
  }
}
