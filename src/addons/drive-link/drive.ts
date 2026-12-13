/**
 * Where a Drive file is in the teacher's My Drive, asked of the Drive API.
 *
 * Only names and folders are asked for, never what is in a file. The file's
 * folders are followed up, one at a time, to the top of My Drive.
 *
 * It is given `fetch`, so the unit tests can give it a Drive of their own.
 */

const FILES = 'https://www.googleapis.com/drive/v3/files';

/** As much of `fetch` as is used here. */
export type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Where a file is, or why it could not be said. */
export type Where =
  /** In My Drive, in these folders, the last being the file's own name. */
  | { kind: 'my-drive'; path: string[] }
  /** In a shared drive, which has no place in My Drive. */
  | { kind: 'shared-drive'; name: string }
  /** Shared with the teacher, and not put in any folder of My Drive. */
  | { kind: 'not-in-my-drive'; name: string }
  /** No such file, or none the teacher may see. */
  | { kind: 'not-found' }
  /** The token is no good any more, so the teacher must sign in again. */
  | { kind: 'signed-out' }
  /** Drive said no, or could not be reached. */
  | { kind: 'failed'; message: string };

interface Item {
  id: string;
  name: string;
  parents?: string[];
  driveId?: string;
}

/** What Drive said instead of an item. */
class Refused extends Error {
  constructor(readonly where: Where) {
    super(where.kind);
  }
}

// No folder in My Drive is this deep. A walk that went on further would be going round.
const DEEPEST = 100;

/**
 * Finds where a Drive file is.
 *
 * @param id the file's ID
 * @param token a token for the teacher's Drive
 */
export async function whereIs(id: string, token: string, fetch: Fetch): Promise<Where> {
  const get = async (itemId: string): Promise<Item> => {
    const body = await ask(`${FILES}/${encodeURIComponent(itemId)}?fields=id,name,parents,driveId&supportsAllDrives=true`, token, fetch);
    if (!isItem(body)) throw new Refused({ kind: 'failed', message: 'Google Drive gave an answer that was not a file.' });
    return body;
  };

  try {
    const file = await get(id);
    if (file.driveId) return { kind: 'shared-drive', name: file.name };
    const top = (await get('root')).id;

    const path = [file.name];
    let item = file;
    for (let depth = 0; depth < DEEPEST; depth++) {
      const parent = item.parents?.[0];
      if (parent === undefined) return { kind: 'not-in-my-drive', name: file.name };
      if (parent === top) return { kind: 'my-drive', path };
      // A folder shared with the teacher, but not their own, cannot be seen past.
      try {
        item = await get(parent);
      } catch (error) {
        if (error instanceof Refused && error.where.kind === 'not-found') return { kind: 'not-in-my-drive', name: file.name };
        throw error;
      }
      path.unshift(item.name);
    }
    return { kind: 'failed', message: 'The file’s folders in Google Drive went on and on.' };
  } catch (error) {
    if (error instanceof Refused) return error.where;
    throw error;
  }
}

/** What a file at a path in My Drive is, as Drive knows it, or why it could not be said. */
export type Known =
  | { kind: 'found'; id: string }
  /** Drive has nothing at the path, or not yet: a file just saved on this Mac takes a while to reach it. */
  | { kind: 'missing' }
  | { kind: 'signed-out' }
  | { kind: 'failed'; message: string };

const FOLDER = 'application/vnd.google-apps.folder';

/**
 * Finds the Drive ID of the file at a path in My Drive, the way back from `whereIs`.
 *
 * Each name is looked for in the folder before it, from the top of My Drive down.
 *
 * @param path the folders in turn, the last being the file's own name
 * @param token a token for the teacher's Drive
 */
export async function idOf(path: readonly string[], token: string, fetch: Fetch): Promise<Known> {
  try {
    let parent = 'root';
    for (const [index, name] of path.entries()) {
      const last = index === path.length - 1;
      const q = `'${quoted(parent)}' in parents and name = '${quoted(name)}' and trashed = false`;
      const body = await ask(`${FILES}?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType)&spaces=drive`, token, fetch);
      const files = (body as { files?: unknown } | null)?.files;
      if (!Array.isArray(files)) return { kind: 'failed', message: 'Google Drive gave an answer that was not a list of files.' };
      // A folder is looked for on the way, and a file that is not a folder at the end.
      const matching = files.filter(
        (file): file is { id: string; mimeType: string } =>
          typeof file?.id === 'string' && typeof file?.mimeType === 'string' && (file.mimeType === FOLDER) !== last,
      );
      if (matching.length === 0) return { kind: 'missing' };
      if (matching.length > 1) return { kind: 'failed', message: `Google Drive has more than one “${name}” in the same folder.` };
      parent = matching[0]!.id;
    }
    return path.length === 0 ? { kind: 'missing' } : { kind: 'found', id: parent };
  } catch (error) {
    if (error instanceof Refused && (error.where.kind === 'signed-out' || error.where.kind === 'failed')) return error.where;
    if (error instanceof Refused) return { kind: 'missing' };
    throw error;
  }
}

/** Asks Drive for something, and has its answer, or throws what Drive said instead. */
async function ask(url: string, token: string, fetch: Fetch): Promise<unknown> {
  let response: Awaited<ReturnType<Fetch>>;
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Refused({ kind: 'failed', message: 'Google Drive could not be reached.' });
  }
  if (response.status === 401) throw new Refused({ kind: 'signed-out' });
  if (response.status === 404) throw new Refused({ kind: 'not-found' });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Refused({ kind: 'failed', message: messageIn(body) ?? `Google Drive said no (${response.status}).` });
  return body;
}

/** A name or ID as it is written between quotes in a Drive search. */
function quoted(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function isItem(body: unknown): body is Item {
  if (typeof body !== 'object' || body === null) return false;
  const { id, name, parents } = body as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string' && (parents === undefined || (Array.isArray(parents) && parents.every((p) => typeof p === 'string')));
}

/** Drive's own words for what went wrong, as in `{ error: { message } }`. */
function messageIn(body: unknown): string | null {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === 'string' && message !== '' ? message : null;
}
