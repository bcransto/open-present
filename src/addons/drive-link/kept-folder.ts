/**
 * The My Drive folder on this Mac, remembered once the teacher has chosen it.
 *
 * As with the library's folder (`src/storage/kept-folder.ts`), Chrome's handle
 * to it is kept in the browser's database, in one of the add-on's own, so
 * that taking the add-on out leaves the app's own databases as they were.
 * After Chrome is restarted the teacher is asked again before it is used.
 */

const DATABASE = 'openpresent-drive-link';
const STORE = 'kept';
const FOLDER = 'my-drive';

function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}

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

/** The My Drive folder chosen before, or `null`. */
export async function keptMyDrive(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return (await withStore<FileSystemDirectoryHandle | undefined>('readonly', (store) => store.get(FOLDER))) ?? null;
  } catch {
    return null;
  }
}

export async function keepMyDrive(folder: FileSystemDirectoryHandle): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.put(folder, FOLDER));
  } catch {
    // It will not be remembered, and is asked for again next time.
  }
}
