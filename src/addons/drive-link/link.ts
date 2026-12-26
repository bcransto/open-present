/**
 * What the page's address says of a lesson in Google Drive.
 *
 * Drive itself opens the app with a `state`, when the teacher chooses Open
 * with > OpenPresent: `?state={"ids":["…"],"action":"open","userId":"…"}`,
 * and when they choose New > OpenPresent in a folder:
 * `?state={"action":"create","folderId":"…","folderResourceKey":"…","userId":"…"}`.
 * The app's own link is shorter, `?drive_id=…`, and is what the address shows
 * once the lesson is open, so that it can be reloaded or kept as a bookmark.
 *
 * Nothing here uses the browser, so the unit tests run it as it is.
 */

/** A folder that Drive named. Some come with a key, which each request that names the folder is then to carry: `create` and `hasFile` in `drive.ts`. */
export interface FolderNamed {
  id: string;
  key?: string;
}

/** What the address asks for. */
export type Asked =
  | { kind: 'none' }
  /** A file by its ID. `account` is Google's ID for whoever chose it in Drive, when Drive opened the app. */
  | { kind: 'file'; id: string; account?: string }
  /** A `drive_id` that is not an ID. */
  | { kind: 'not-an-id'; given: string }
  /** Drive's New > OpenPresent: a new lesson, in this folder. `account` is Google's ID for whoever chose it. */
  | { kind: 'new'; folder: FolderNamed; account?: string }
  /** A `state` from Drive that names no one file to open, or a folder that can be none. */
  | { kind: 'not-understood' };

// A Drive file's ID is letters, digits, `-` and `_`, as in 1GCgo7T3Y4fpYgWqi_HihLJEIhg4-NVhq.
const AN_ID = /^[A-Za-z0-9_-]+$/;

/** A folder of this ID, with its key if it was given one that can be: letters, digits, `-` and `_`, as an ID is. `null` if the ID can be none. */
export function folderNamed(id: unknown, key: unknown): FolderNamed | null {
  if (!isDriveId(id)) return null;
  return typeof key === 'string' && AN_ID.test(key) ? { id, key } : { id };
}

/** What Drive takes for the top of My Drive, wherever it takes a folder's ID. */
const MY_DRIVE = 'root';

/** True for what could be a Drive file's ID. Whatever is read as one, from an address or from what was stored, is asked here. */
export function isDriveId(given: unknown): given is string {
  return typeof given === 'string' && AN_ID.test(given);
}

/**
 * Reads the Drive file a page's address asks for. What Drive itself put there is read before the app's own link.
 *
 * @param search the address's query, `location.search`, with or without its `?`
 */
export function askedFor(search: string): Asked {
  const query = new URLSearchParams(search);
  const state = query.get('state');
  if (state !== null) return askedByDrive(state);
  const given = query.get('drive_id');
  if (given === null) return { kind: 'none' };
  const id = given.trim();
  return isDriveId(id) ? { kind: 'file', id } : { kind: 'not-an-id', given };
}

function askedByDrive(state: string): Asked {
  let said: unknown;
  try {
    said = JSON.parse(state);
  } catch {
    return { kind: 'not-understood' };
  }
  if (typeof said !== 'object' || said === null) return { kind: 'not-understood' };
  const { action, ids, folderId, folderResourceKey, userId } = said as Record<string, unknown>;
  const by = typeof userId === 'string' && userId !== '' ? { account: userId } : {};
  if (action === 'create') {
    // Google's guide has a file made at the top of My Drive where Drive names no folder.
    const folder = folderNamed(folderId ?? MY_DRIVE, folderResourceKey);
    return folder ? { kind: 'new', folder, ...by } : { kind: 'not-understood' };
  }
  // Of several files chosen in Drive, the first is opened: a window holds one lesson.
  const id = Array.isArray(ids) ? ids[0] : undefined;
  if (action !== 'open' || !isDriveId(id)) return { kind: 'not-understood' };
  return { kind: 'file', id, ...by };
}

/**
 * A page's query, naming another Drive file, or none. What Drive put there is taken off, and anything else is kept.
 *
 * @param search the address's query, `location.search`, with or without its `?`
 * @param id the file's ID, or `null` for no file
 * @returns the query with its `?`, or `''` if nothing is left in it
 */
export function namingFile(search: string, id: string | null): string {
  const query = new URLSearchParams(search);
  query.delete('state');
  if (id === null) query.delete('drive_id');
  else query.set('drive_id', id);
  const left = query.toString();
  return left === '' ? '' : `?${left}`;
}
