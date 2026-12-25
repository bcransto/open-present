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
const FIELDS = `id,name,mimeType,${REVISION_FIELDS},capabilities/canEdit,trashed,sha256Checksum`;

/**
 * How long Drive is given to answer, in milliseconds, before a request is given up as one that failed. A
 * request that is never answered would otherwise never end: the teacher would be told nothing, and the save
 * that waits its turn behind it would never be made.
 *
 * Half a minute is for a request that sends and fetches no file, which Drive answers in well under a second.
 * A request that sends a file is given that and the time the file takes over the slowest link it is meant to
 * work on, 400 kilobits a second, which is 50,000 bytes: so a lesson of 2 megabytes has 70 seconds, and one of
 * 50 megabytes, with a long PDF in it, has 17 minutes. Fetching a file is given five minutes, since how big it
 * is is not known until it has come.
 */
const ANSWER_WITHIN = 30_000;
const SLOWEST_LINK = 50_000;
const FETCH_WITHIN = 5 * 60_000;

/** How long a request that sends so many bytes is given: see `ANSWER_WITHIN`. */
export function timeToSend(bytes: number): number {
  return ANSWER_WITHIN + (bytes / SLOWEST_LINK) * 1000;
}

/** What is said of a request that Drive did not answer in time. */
const NO_ANSWER = 'Google Drive did not answer in time. Save can be pressed again.';

/** As much of `fetch` as is used here. */
export type Fetch = (
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: Uint8Array; signal?: AbortSignal },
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
  /** What tells exactly what is in the file, as Drive works it out: `contentHash` of the same bytes is the same. `null` if Drive gave none. */
  sha256: string | null;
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
    const answer = await ask(`${FILES}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, token, fetch, {}, FETCH_WITHIN);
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
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': file.mimeType }, body: bytes }, timeToSend(bytes.byteLength))
      : await ask(`${to}&uploadType=media`, token, fetch, { method: 'PATCH', headers: { 'Content-Type': file.mimeType }, body: bytes }, timeToSend(bytes.byteLength));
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
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes }, timeToSend(bytes.byteLength))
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

/**
 * Asks Drive for something, and has its answer, or throws what Drive said instead. An asking that Drive does
 * not answer in time is broken off, and is one that failed.
 *
 * @param within how long Drive is given to answer, in milliseconds
 */
export async function ask(
  url: string,
  token: string,
  fetch: Fetch,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array } = {},
  within = ANSWER_WITHIN,
): Promise<Awaited<ReturnType<Fetch>>> {
  let response: Awaited<ReturnType<Fetch>>;
  const givenUp = new AbortController();
  const limit = setTimeout(() => givenUp.abort(), within);
  try {
    response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` }, signal: givenUp.signal });
  } catch {
    throw new Refused({ kind: 'failed', message: givenUp.signal.aborted ? NO_ANSWER : 'Google Drive could not be reached.' });
  } finally {
    clearTimeout(limit);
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
  const { id, name, mimeType, headRevisionId, modifiedTime, capabilities, trashed, sha256Checksum } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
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
    sha256: typeof sha256Checksum === 'string' ? sha256Checksum.toLowerCase() : null,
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

/** What tells exactly what some bytes are, as Drive says it of a file's: their SHA-256, in hexadecimal. */
export async function contentHash(bytes: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()));
  return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
