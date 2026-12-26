import type { AssetMap } from '../format';

/**
 * A copy of each window's lesson, kept in the browser's own storage
 * (IndexedDB) so that nothing is lost when Chrome quits, crashes or reloads.
 *
 * Each window has its own slot. A window that is reloaded finds its own slot
 * again. A window that is opened fresh takes over the most recent slot whose
 * window has gone, which is how a lesson comes back after Chrome is restarted.
 * A slot that belongs to a window still open is never touched. A window that
 * was opened for a lesson of its own, as by a link, takes over only a slot
 * that holds that very lesson: any other is left for a window that is opened
 * for nothing else. A window that was opened to begin a new lesson takes over
 * none, and one that had a lesson of its own leaves it in its slot, for a
 * window opened plainly, and goes on in another: see `Autosave.leave`.
 *
 * PDFs are stored once, by their content hash, apart from the slots, so
 * saving a change writes a few kilobytes, not the whole PDF.
 */

const DATABASE = 'openpresent';
const SLOTS = 'slots';
const ASSETS = 'assets';

const WINDOW_ID_KEY = 'openpresent.window';
const WINDOW_LOCK = 'openpresent.window.';
const ADOPTION_LOCK = 'openpresent.adopt';

/** How long an abandoned slot with unsaved changes is kept, in milliseconds. */
const KEEP_ABANDONED_FOR = 30 * 24 * 60 * 60 * 1000;

/** One window's lesson and where it stood. */
export interface Snapshot {
  /** The lesson.json text. */
  lessonJson: string;
  /** The assets the lesson uses, by path. Their bytes are stored separately. */
  assetPaths: string[];
  /** The file the lesson is saved as, if it has been saved. */
  fileName: string | null;
  handle: FileSystemFileHandle | null;
  /**
   * Where the lesson is kept, if that is not a file on this Mac but a place of an add-on's: what the lesson
   * says of it, stored here with the lesson so that the two cannot come apart. Absent from a copy stored before
   * this was kept.
   */
  elsewhere?: { by: string; where: unknown } | null;
  /** True if the lesson has changes its file does not. */
  dirty: boolean;
  /** The page in view, counting from 0. */
  pageIndex: number;
  /**
   * True if the window was in teach mode. A reload in the middle of a class
   * must come back the same way, not show the hidden answers.
   */
  teaching?: boolean;
  updatedAt: number;
}

export interface Restored {
  snapshot: Snapshot;
  assets: AssetMap;
  /** True if the lesson was left behind, by a window now gone or by this one (`Autosave.leave`), and is not what this window had as it was reloaded. */
  leftBehind: boolean;
}

/** What a window is, to whatever decides which lesson it takes up. */
export interface WindowOpened {
  /**
   * True for a window that has only now been opened. False for one that was reloaded, or that Chrome brought
   * back with its tab: such a window has shown a lesson before, and what it showed was its own.
   */
  afresh: boolean;
}

function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error);
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function openDatabase(): Promise<IDBDatabase> {
  const opening = indexedDB.open(DATABASE, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore(SLOTS);
    opening.result.createObjectStore(ASSETS);
  };
  return request(opening);
}

/** Takes a lock and holds it until what this gives is called, or this window closes. Gives `null` if another window has it. */
function holdLock(name: string): Promise<(() => void) | null> {
  return new Promise((resolve) => {
    void navigator.locks.request(name, { ifAvailable: true }, (lock) => {
      if (!lock) return resolve(null);
      return new Promise<void>((letGo) => resolve(letGo));
    });
  });
}

/** What a window's slot is known by, and what says that the window no longer has it. */
interface WindowId {
  id: string;
  letGo: () => void;
}

/**
 * This window's id. It is kept in session storage, so it survives a reload
 * and is gone when the window closes. The lock says the window is alive.
 */
async function claimWindowId(): Promise<WindowId & { afresh: boolean }> {
  let id = sessionStorage.getItem(WINDOW_ID_KEY);
  // A window that has an id from before has been here before. One that takes another's copy of an id has not.
  let afresh = id === null;
  for (;;) {
    id ??= crypto.randomUUID();
    const letGo = await holdLock(WINDOW_LOCK + id);
    if (letGo) {
      sessionStorage.setItem(WINDOW_ID_KEY, id);
      return { id, letGo, afresh };
    }
    // A duplicated tab starts with a copy of the first one's id. Take another.
    id = null;
    afresh = true;
  }
}

export class Autosave {
  readonly #database: IDBDatabase;
  #window: WindowId;
  /** The slot this window left its lesson in, which is given up once this window has another lesson to store: see `leave`. */
  #left: string | null = null;
  /** Paths of the assets already stored, so each is written once. */
  readonly #storedAssets: Set<string>;

  /** The lesson this window should start with, if there is one to bring back. */
  readonly restored: Restored | null;

  private constructor(database: IDBDatabase, window: WindowId, storedAssets: Set<string>, restored: Restored | null) {
    this.#database = database;
    this.#window = window;
    this.#storedAssets = storedAssets;
    this.restored = restored;
  }

  /**
   * Opens the store and finds this window's lesson. Rejects if the browser's storage cannot be used.
   *
   * @param adopts for a window with no lesson of its own stored: which of the lessons that windows now gone
   *   left behind it may take up, given what kind of window it is. It takes the latest of those.
   */
  static async start(adopts: (left: Snapshot, window: WindowOpened) => boolean): Promise<Autosave> {
    const database = await openDatabase();
    const { afresh, ...window } = await claimWindowId();

    // One window at a time decides which abandoned slot it takes. The lock matters: which windows are alive is
    // found out before the slots are read, and a window that started meanwhile must not be taken for one that has gone.
    const claimed = await navigator.locks.request(ADOPTION_LOCK, () => claimSlot(database, window.id, (left) => adopts(left, { afresh })));
    const snapshot = claimed?.snapshot ?? null;

    const assets: AssetMap = new Map();
    if (snapshot) {
      const store = database.transaction(ASSETS).objectStore(ASSETS);
      for (const path of snapshot.assetPaths) {
        const bytes = await request<Uint8Array | undefined>(store.get(path));
        if (bytes) assets.set(path, bytes);
      }
    }

    const stored = await request(database.transaction(ASSETS).objectStore(ASSETS).getAllKeys());
    return new Autosave(database, window, new Set(stored.map(String)), snapshot ? { snapshot, assets, leftBehind: claimed!.leftBehind } : null);
  }

  /** Stores this window's lesson, replacing what was stored before. */
  async save(snapshot: Omit<Snapshot, 'assetPaths' | 'updatedAt'>, assets: AssetMap): Promise<void> {
    const transaction = this.#database.transaction([SLOTS, ASSETS], 'readwrite');
    const done = finished(transaction);

    const assetStore = transaction.objectStore(ASSETS);
    const added: string[] = [];
    for (const [path, bytes] of assets) {
      if (this.#storedAssets.has(path)) continue;
      // Bytes read out of a lesson file can be a window onto the whole file.
      // Storing that would store the whole file, so take just the PDF.
      const own = bytes.byteLength === bytes.buffer.byteLength ? bytes : bytes.slice();
      assetStore.put(own, path);
      added.push(path);
    }

    const record: Snapshot = { ...snapshot, assetPaths: [...assets.keys()], updatedAt: Date.now() };
    transaction.objectStore(SLOTS).put(record, this.#window.id);
    // Nothing is there to delete if another window has taken the lesson up since: it has it in a slot of its own.
    if (this.#left !== null) transaction.objectStore(SLOTS).delete(this.#left);

    await done;
    this.#left = null;
    for (const path of added) this.#storedAssets.add(path);
  }

  /** Forgets this window's lesson, for when there is nothing worth bringing back. */
  async clear(): Promise<void> {
    const transaction = this.#database.transaction(SLOTS, 'readwrite');
    const done = finished(transaction);
    transaction.objectStore(SLOTS).delete(this.#window.id);
    await done;
  }

  /**
   * Leaves this window's lesson in its slot, as a window that closes does, and goes on as another window with
   * nothing stored: for when a new lesson is about to be begun here. A window opened plainly, this one
   * reloaded among them, then takes the lesson up, until the new one is first stored, which gives it up.
   */
  async leave(): Promise<void> {
    const was = this.#window;
    sessionStorage.removeItem(WINDOW_ID_KEY);
    this.#window = await claimWindowId();
    this.#left = was.id;
    was.letGo();
  }
}

/**
 * Finds the slot this window starts from, and tidies up the rest: its own slot
 * if it has one (a reload), otherwise the newest slot whose window is gone
 * that this window may adopt.
 */
async function claimSlot(database: IDBDatabase, windowId: string, adopts: (left: Snapshot) => boolean): Promise<{ snapshot: Snapshot; leftBehind: boolean } | null> {
  const alive = new Set((await navigator.locks.query()).held?.map((lock) => lock.name));

  const transaction = database.transaction([SLOTS, ASSETS], 'readwrite');
  const done = finished(transaction);
  const slots = transaction.objectStore(SLOTS);
  const assets = transaction.objectStore(ASSETS);

  const keys = (await request(slots.getAllKeys())).map(String);
  const records = await request<Snapshot[]>(slots.getAll());
  const all = keys.map((key, index) => ({ key, snapshot: records[index]! }));

  let mine = all.find((slot) => slot.key === windowId)?.snapshot ?? null;
  let leftBehind = false;
  const kept = new Set<string>();
  const abandoned = all
    .filter((slot) => slot.key !== windowId && !alive.has(WINDOW_LOCK + slot.key))
    .sort((a, b) => b.snapshot.updatedAt - a.snapshot.updatedAt);

  for (const slot of all) if (alive.has(WINDOW_LOCK + slot.key) || slot.key === windowId) kept.add(slot.key);

  if (!mine) {
    const taken = abandoned.find((slot) => adopts(slot.snapshot));
    if (taken) {
      mine = taken.snapshot;
      leftBehind = true;
      slots.put(mine, windowId);
      slots.delete(taken.key);
      kept.add(windowId);
      abandoned.splice(abandoned.indexOf(taken), 1);
    }
  }
  // The newest of the rest, if this window would not have had it, is left as it is, changes or none, with its
  // pictures and PDF pages: it is what the next window that is opened plainly takes up.
  const next = abandoned[0];
  if (next && !adopts(next.snapshot)) kept.add(next.key);

  // Of the other abandoned slots, keep only recent ones with unsaved changes,
  // for the next window that opens.
  const cutoff = Date.now() - KEEP_ABANDONED_FOR;
  for (const slot of abandoned) {
    if (kept.has(slot.key)) continue;
    if (slot.snapshot.dirty && slot.snapshot.updatedAt > cutoff) kept.add(slot.key);
    else slots.delete(slot.key);
  }

  // Drop PDFs that no remaining slot uses.
  const inUse = new Set<string>(mine?.assetPaths);
  for (const slot of all) {
    if (kept.has(slot.key)) for (const path of slot.snapshot.assetPaths) inUse.add(path);
  }
  for (const path of (await request(assets.getAllKeys())).map(String)) {
    if (!inUse.has(path)) assets.delete(path);
  }

  await done;
  return mine && { snapshot: mine, leftBehind };
}
