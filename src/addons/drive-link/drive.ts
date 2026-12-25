/**
 * A file in Google Drive: what it is, what is in it, and saving over it, as a lesson is, and as the settings are
 * (`settings-file.ts`).
 *
 * The token is for the files the teacher has opened with OpenPresent, and no
 * others: Drive answers for any other file as if there were none.
 *
 * It is given `fetch`, so the unit tests can give it a Drive of their own.
 */

export const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
/** What Drive is asked for to tell one saving of a file from the next, as `revisionIn` reads it. */
export const REVISION_FIELDS = 'headRevisionId,modifiedTime';
const FIELDS = `id,name,mimeType,${REVISION_FIELDS},capabilities/canEdit,trashed`;

/** As much of `fetch` as is used here. */
export type Fetch = (
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: Uint8Array },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

/** A file, as Drive knows it. */
export interface DriveFile {
  id: string;
  name: string;
  /** What kind of file Drive takes it for, which saving leaves as it is. */
  mimeType: string;
  /** Changes whenever what is in the file does, so that someone else's saving can be told. `null` if Drive gave nothing to tell by. */
  revision: string | null;
  /** Whether the teacher may save over it. */
  canEdit: boolean;
  /**
   * Whether it is in Drive's trash. Drive still serves a file that is there, and still takes a saving over
   * it, so nothing but this says that the file is one the teacher threw away.
   */
  trashed: boolean;
}

/** Why Drive did not do what was asked. */
export type Refusal =
  /** No such file, or none the teacher has opened with OpenPresent. */
  | { kind: 'not-found' }
  /** The token is no good any more, so the teacher must sign in again. */
  | { kind: 'signed-out' }
  /** Drive said no, or could not be reached. */
  | { kind: 'failed'; message: string };

/** What Drive said instead of an answer. */
export class Refused extends Error {
  constructor(readonly why: Refusal) {
    super(why.kind);
  }
}

/** Runs something that asks Drive, giving back what Drive refused with if it did. */
export async function orRefusal<T>(asking: () => Promise<T>): Promise<T | Refusal> {
  try {
    return await asking();
  } catch (error) {
    if (error instanceof Refused) return error.why;
    throw error;
  }
}

/**
 * Asks Drive what a file is.
 *
 * @param id the file's ID
 * @param token a token for the teacher's Drive
 */
export function about(id: string, token: string, fetch: Fetch): Promise<{ kind: 'file'; file: DriveFile } | Refusal> {
  return orRefusal(async () => {
    const answer = await ask(`${FILES}/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`, token, fetch);
    return { kind: 'file', file: fileIn(await answer.json().catch(() => null)) };
  });
}

/** Fetches what is in a file. */
export function contents(id: string, token: string, fetch: Fetch): Promise<{ kind: 'bytes'; bytes: Uint8Array } | Refusal> {
  return orRefusal(async () => {
    const answer = await ask(`${FILES}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, token, fetch);
    try {
      return { kind: 'bytes', bytes: new Uint8Array(await answer.arrayBuffer()) };
    } catch {
      throw new Refused({ kind: 'failed', message: 'The file stopped coming from Google Drive part way.' });
    }
  });
}

/**
 * Saves over what is in a file, leaving its name, its folder and who it is shared with as they are.
 *
 * Drive is first asked for an address to send the file to, and then sent it there, which is its way for
 * a file of any size. Should it give no such address, the file is sent in the one asking.
 *
 * @returns the file as Drive knows it now
 */
export function replace(
  file: Pick<DriveFile, 'id' | 'mimeType'>,
  bytes: Uint8Array,
  token: string,
  fetch: Fetch,
): Promise<{ kind: 'saved'; file: DriveFile } | Refusal> {
  return orRefusal(async () => {
    const to = `${UPLOAD}/${encodeURIComponent(file.id)}?supportsAllDrives=true&fields=${FIELDS}`;
    const start = await ask(`${to}&uploadType=resumable`, token, fetch, {
      method: 'PATCH',
      headers: { 'X-Upload-Content-Type': file.mimeType, 'X-Upload-Content-Length': String(bytes.byteLength) },
    });
    const where = start.headers.get('Location');
    const sent = where
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': file.mimeType }, body: bytes })
      : await ask(`${to}&uploadType=media`, token, fetch, { method: 'PATCH', headers: { 'Content-Type': file.mimeType }, body: bytes });
    return { kind: 'saved', file: fileIn(await sent.json().catch(() => null)) };
  });
}

/**
 * Makes a new file in a folder.
 *
 * As with saving over one, Drive is first asked for an address to send the file to. Should it give
 * none, the file and what it is called are sent together in the one asking.
 *
 * @param folderId the folder's ID, as the teacher chose it, or `root` for the top of My Drive
 * @param as what kind of file it is, a lesson unless it says, and what the app sets on it for itself alone, to find it by
 * @returns the file as Drive knows it
 */
export function create(
  name: string,
  folderId: string,
  bytes: Uint8Array,
  token: string,
  fetch: Fetch,
  as: { mimeType: string; appProperties?: Record<string, string> } = { mimeType: LESSON_TYPE },
): Promise<{ kind: 'saved'; file: DriveFile } | Refusal> {
  const type = as.mimeType;
  return orRefusal(async () => {
    const to = `${UPLOAD}?supportsAllDrives=true&fields=${FIELDS}`;
    const called = new TextEncoder().encode(JSON.stringify({
        name,
        parents: [folderId],
        // A lesson's kind Drive knows by its name's ending, and it is sent as no more than that.
        ...(type === LESSON_TYPE ? {} : { mimeType: type }),
        ...(as.appProperties ? { appProperties: as.appProperties } : {}),
      }));
    const start = await ask(`${to}&uploadType=resumable`, token, fetch, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(bytes.byteLength) },
      body: called,
    });
    const where = start.headers.get('Location');
    const sent = where
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes })
      : await ask(`${to}&uploadType=multipart`, token, fetch, {
          method: 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${BOUNDARY}` },
          body: joined(
            new TextEncoder().encode(`--${BOUNDARY}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`),
            called,
            new TextEncoder().encode(`\r\n--${BOUNDARY}\r\nContent-Type: ${type}\r\n\r\n`),
            bytes,
            new TextEncoder().encode(`\r\n--${BOUNDARY}--`),
          ),
        });
    return { kind: 'saved', file: fileIn(await sent.json().catch(() => null)) };
  });
}

// What a lesson file is sent as. Drive knows it for a lesson by its name's ending.
const LESSON_TYPE = 'application/octet-stream';
const BOUNDARY = 'openpresent-lesson-boundary';

function joined(...parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.byteLength;
  }
  return whole;
}

/** Asks Drive for something, and has its answer, or throws what Drive said instead. */
export async function ask(
  url: string,
  token: string,
  fetch: Fetch,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array } = {},
): Promise<Awaited<ReturnType<Fetch>>> {
  let response: Awaited<ReturnType<Fetch>>;
  try {
    response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  } catch {
    throw new Refused({ kind: 'failed', message: 'Google Drive could not be reached.' });
  }
  if (response.status === 401) throw new Refused({ kind: 'signed-out' });
  if (response.status === 404) throw new Refused({ kind: 'not-found' });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Refused({ kind: 'failed', message: messageIn(body) ?? `Google Drive said no (${response.status}).` });
  }
  return response;
}

function fileIn(body: unknown): DriveFile {
  const { id, name, mimeType, headRevisionId, modifiedTime, capabilities, trashed } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof id !== 'string' || typeof name !== 'string') throw new Refused({ kind: 'failed', message: 'Google Drive gave an answer that was not a file.' });
  const revision = revisionIn({ headRevisionId, modifiedTime });
  return {
    id,
    name,
    mimeType: typeof mimeType === 'string' && mimeType !== '' ? mimeType : 'application/octet-stream',
    revision,
    // Drive is believed when it says no. Said nothing, the saving itself will tell.
    canEdit: (capabilities as { canEdit?: unknown } | null | undefined)?.canEdit !== false,
    trashed: trashed === true,
  };
}

/** What tells one saving of a file from the next, of what Drive said of it: its head revision, or else when it was last saved. */
export function revisionIn({ headRevisionId, modifiedTime }: { headRevisionId?: unknown; modifiedTime?: unknown }): string | null {
  return typeof headRevisionId === 'string' ? headRevisionId : typeof modifiedTime === 'string' ? modifiedTime : null;
}

/** Drive's own words for what went wrong, as in `{ error: { message } }`. */
function messageIn(body: unknown): string | null {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === 'string' && message !== '' ? message : null;
}
