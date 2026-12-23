/**
 * Asking the browser to keep what the app keeps on this Mac: the settings, the lesson brought back after a window
 * closes, the folder chosen for the library, and the rest. A browser may clear what a page keeps by itself, as when
 * the Mac runs short of space, unless it has agreed not to; then only the teacher clearing it by hand takes it. One
 * answer covers all a page keeps, so it is asked for once, here.
 */

/** What the browser gives for this, its `navigator.storage`: either may be missing, as in a browser without them. */
export interface StorageKeeper {
  persisted?(): Promise<boolean>;
  persist?(): Promise<boolean>;
}

/** Whether the browser agreed to keep it, would not, or has no way to be asked. */
export type StorageKept = 'kept' | 'not kept' | 'cannot ask';

/**
 * Asks the browser to keep what is kept on this Mac, unless it has agreed already, as asking again can put a
 * question to the teacher in some browsers. Never throws: a browser that fails to answer has not agreed.
 *
 * @param keeper the browser's `navigator.storage`, which a browser without it has not
 */
export async function keepStorage(keeper: StorageKeeper | undefined): Promise<StorageKept> {
  if (!keeper?.persist) return 'cannot ask';
  try {
    if (await keeper.persisted?.()) return 'kept';
    return (await keeper.persist()) ? 'kept' : 'not kept';
  } catch {
    return 'not kept';
  }
}
