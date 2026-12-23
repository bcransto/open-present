/**
 * The settings kept in Google Drive: a file the teacher can see, `OpenPresent Settings.json`, which the app makes at the
 * top of My Drive, and which the teacher may move to any folder.
 *
 * The token reaches only the files the app made or was given, and a file the app made is the app's in Drive wherever
 * the teacher signs in to it, so a browser on another Mac finds it by asking Drive for it, with no window for choosing.
 * It is looked for by what the app set on it for itself alone, which a rename leaves, and by its name.
 *
 * Drive takes no condition on a save, so the file is looked at just before it is saved over, and just after: when
 * it is no longer what was read, nothing is sent, or what was sent has been saved over since, and the app is told
 * that it has moved on, to match again from what it holds then.
 *
 * It is given `fetch`, so the unit tests can give it a Drive of their own.
 */

import type { PlaceRead, PlaceWrite, Trouble } from '../../settings/place';
import { FILES, REVISION_FIELDS, Refused, ask, contents, create, orRefusal, replace, revisionIn } from './drive';
import type { Fetch, Refusal } from './drive';

export const SETTINGS_NAME = 'OpenPresent Settings.json';
/** What the app sets on the file for itself, which no one else sees, to find it by wherever it is and whatever it is called. */
const MARK = { key: 'openpresent', value: 'settings' };
// The teacher's own alone: a colleague's shared with them, or one in a shared drive, is never taken for theirs.
const QUERY = `(appProperties has { key='${MARK.key}' and value='${MARK.value}' } or name = '${SETTINGS_NAME}') and 'me' in owners and trashed = false`;
const SETTINGS_TYPE = 'application/json';
const FIELDS = `id,createdTime,${REVISION_FIELDS},size,trashed,ownedByMe`;
/** The most a settings file can be, as a settings file chosen to import can, so that a file of that name that is no settings file is not fetched. */
const LARGEST = 1024 * 1024;

/** The file, as Drive says of it. */
interface Found {
  id: string;
  createdTime: string;
  modifiedTime: string | null;
  revision: string | null;
  size: number;
  trashed: boolean;
  /** Whether it is the teacher's own: one in a shared drive is the drive's, and one shared with them its owner's. */
  own: boolean;
}

/** The time by Google's clock that an answer says it was given, if it says. */
function clockOf(answer: Awaited<ReturnType<Fetch>>): number | null {
  const at = Date.parse(answer.headers.get('Date') ?? '');
  return Number.isFinite(at) ? at : null;
}

function foundIn(body: unknown): Found | null {
  const { id, createdTime, modifiedTime, headRevisionId, size, trashed, ownedByMe } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof id !== 'string') return null;
  return {
    id,
    createdTime: typeof createdTime === 'string' ? createdTime : '',
    modifiedTime: typeof modifiedTime === 'string' ? modifiedTime : null,
    revision: revisionIn({ headRevisionId, modifiedTime }),
    size: Number(size ?? 0),
    trashed: trashed === true,
    own: ownedByMe === true,
  };
}

/**
 * The teacher's own files of the app's settings in Drive, the one made first first, with Google's time. Drive gives
 * the oldest first, so the first page is all that is read: `more` says whether there are more than it holds.
 */
async function settingsFiles(token: string, fetch: Fetch): Promise<{ files: Found[]; more: boolean; now: number | null }> {
  const query = new URLSearchParams({ q: QUERY, fields: `files(${FIELDS}),nextPageToken,incompleteSearch`, orderBy: 'createdTime', pageSize: '100' });
  const answer = await ask(`${FILES}?${query}`, token, fetch);
  const listed = (await answer.json().catch(() => null)) as { files?: unknown; nextPageToken?: unknown; incompleteSearch?: unknown } | null;
  if (!Array.isArray(listed?.files)) throw new Refused({ kind: 'failed', message: 'Google Drive gave an answer that was not a list of files.' });
  // The one made first may be among those not looked at, and another Mac may find it.
  if (listed.incompleteSearch === true) throw new Refused({ kind: 'failed', message: 'Google Drive could not look everywhere for the settings file just now.' });
  const files = listed.files.map(foundIn).filter((file): file is Found => file !== null && !file.trashed);
  // The same one on every Mac: two made at the same moment by two Macs are told apart by ID.
  files.sort((one, other) => one.createdTime.localeCompare(other.createdTime) || one.id.localeCompare(other.id));
  return { files, more: typeof listed.nextPageToken === 'string', now: clockOf(answer) };
}

/** What Drive says of one file now, which may be in the bin, or null if there is none the teacher may reach. */
async function look(id: string, token: string, fetch: Fetch): Promise<{ file: Found | null; now: number | null }> {
  try {
    const answer = await ask(`${FILES}/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`, token, fetch);
    return { file: foundIn(await answer.json().catch(() => null)), now: clockOf(answer) };
  } catch (error) {
    if (error instanceof Refused && error.why.kind === 'not-found') return { file: null, now: null };
    throw error;
  }
}

/**
 * What the teacher is told of the settings files there are besides the one used, which the app leaves alone.
 *
 * @param more whether Drive has more than it gave
 */
function othersSaid(others: number, more: boolean): string | null {
  if (more) return `Google Drive has at least ${others + 1} more settings files of OpenPresent’s. The one made first is used, and the others are left as they are: put them in the bin.`;
  if (others <= 0) return null;
  return others === 1
    ? 'Google Drive has another settings file of OpenPresent’s. The one made first is used, and the other is left as it is: put it in the bin.'
    : `Google Drive has ${others} more settings files of OpenPresent’s. The one made first is used, and the others are left as they are: put them in the bin.`;
}

/** What the app is told for what Drive refused with. */
function trouble(why: Refusal): Trouble {
  if (why.kind === 'signed-out') return { kind: 'signed-out' };
  return { kind: 'failed', message: why.kind === 'failed' ? why.message : 'Google Drive has no such file for you.' };
}

/**
 * Reads the settings kept in Drive.
 *
 * @param where the file's ID where they were found the last time, if they were
 */
export async function readSettings(where: string | null, token: string, fetch: Fetch): Promise<PlaceRead> {
  const read = await orRefusal(async (): Promise<PlaceRead> => {
    const { files, more, now } = await settingsFiles(token, fetch);
    let file = files[0];
    if (!file && where) {
      const known = await look(where, token, fetch);
      // No longer the teacher's own is as good as gone: another's, or a shared drive's, is never theirs to match with.
      if (!known.file?.own) return { kind: 'gone', why: 'deleted', now };
      if (known.file.trashed) return { kind: 'gone', why: 'binned', now };
      // Drive's search can be a moment behind what it holds.
      file = known.file;
    }
    if (!file) return { kind: 'none', now };
    // Without it, every save over the file would be taken for one another Mac saved over since.
    if (file.revision === null) throw new Refused({ kind: 'failed', message: 'Google Drive did not say which saving of the settings file it holds, so it cannot be matched with safely.' });
    let text = '';
    if (file.size <= LARGEST) {
      const got = await contents(file.id, token, fetch);
      if (got.kind !== 'bytes') throw new Refused(got);
      text = new TextDecoder().decode(got.bytes);
    }
    const savedAt = file.modifiedTime === null ? Number.NaN : Date.parse(file.modifiedTime);
    return {
      kind: 'found',
      text,
      where: file.id,
      revision: file.revision,
      savedAt: Number.isFinite(savedAt) ? savedAt : null,
      note: othersSaid(files.length - 1, more),
      now,
    };
  });
  return 'now' in read ? read : { ...trouble(read), now: null };
}

/**
 * Puts a settings file in Drive: over the file that was read, unless it has moved on since, or, with none read, as a
 * new file at the top of My Drive, unless one has come since.
 */
export async function writeSettings(text: string, over: { where: string; revision: string } | null, token: string, fetch: Fetch): Promise<PlaceWrite> {
  const bytes = new TextEncoder().encode(text);
  const written = await orRefusal(async (): Promise<PlaceWrite> => {
    if (over) {
      const before = await look(over.where, token, fetch);
      if (!before.file?.own || before.file.trashed || before.file.revision !== over.revision) return { kind: 'moved-on', now: before.now };
      const saved = await replace({ id: over.where, mimeType: SETTINGS_TYPE }, bytes, token, fetch);
      // In the bin or gone since it was looked at: what it holds now is for reading again to say.
      if (saved.kind === 'not-found') return { kind: 'moved-on', now: before.now };
      if (saved.kind !== 'saved') throw new Refused(saved);
      const after = await look(over.where, token, fetch);
      if (!after.file || after.file.revision !== saved.file.revision) return { kind: 'moved-on', now: after.now };
      return { kind: 'written', where: over.where, revision: after.file.revision ?? '', now: after.now };
    }
    const already = await settingsFiles(token, fetch);
    if (already.files.length > 0) return { kind: 'moved-on', now: already.now };
    const made = await create(SETTINGS_NAME, 'root', bytes, token, fetch, { mimeType: SETTINGS_TYPE, appProperties: { [MARK.key]: MARK.value } });
    if (made.kind !== 'saved') throw new Refused(made);
    // Another Mac may have made one at the same moment: the one made first is every Mac's.
    const after = await settingsFiles(token, fetch);
    if (after.files.length > 0 && after.files[0]!.id !== made.file.id) return { kind: 'moved-on', now: after.now };
    return { kind: 'written', where: made.file.id, revision: made.file.revision ?? '', now: after.now };
  });
  return 'now' in written ? written : { ...trouble(written), now: null };
}
