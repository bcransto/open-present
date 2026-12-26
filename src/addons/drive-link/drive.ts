/**
 * A file in Google Drive: what it is, what is in it, and saving over it, as a lesson is, and as the settings are
 * (`settings-file.ts`).
 *
 * The token is for the files the teacher has opened with OpenPresent, and no
 * others: Drive answers for any other file as if there were none.
 *
 * It is given `fetch`, so the unit tests can give it a Drive of their own.
 */

import type { FolderNamed } from './link';

export const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
/** What Drive is asked for to tell one saving of a file from the next, as `revisionIn` reads it. */
export const REVISION_FIELDS = 'headRevisionId,modifiedTime';
const FIELDS = `id,name,mimeType,${REVISION_FIELDS},capabilities/canEdit,trashed,sha256Checksum`;

/**
 * How long Drive may say nothing, in milliseconds, before a request is given up as one that failed. A request
 * that never ends would otherwise leave the teacher told nothing, and the save that waits its turn behind it
 * never made.
 *
 * It is a limit on silence, and not on the whole of a request. Drive has half a minute to begin its answer,
 * which it does in well under a second, and from then on half a minute for each next piece of the answer. So a
 * large lesson that is still coming is never cut off, however long all of it takes, and one that stops coming
 * part way is given up.
 *
 * A request that sends a file cannot be watched as it goes: the browser says nothing until Drive answers. It
 * is given the half minute and the time the file takes over the slowest link it is meant to work on, 400
 * kilobits a second, which is 50,000 bytes: so a lesson of 2 megabytes has 70 seconds, and one of 50
 * megabytes, with a long PDF in it, has 17 minutes.
 */
const SILENT_FOR = 30_000;
const SLOWEST_LINK = 50_000;

/** How long Drive is given to begin its answer to a request that sends so many bytes of a file: see `SILENT_FOR`. */
export function timeToSend(bytes: number): number {
  return SILENT_FOR + (bytes / SLOWEST_LINK) * 1000;
}

/**
 * What is said of a request that was given up. Each says what happened and no more. What the teacher can do
 * next is said by whatever was asking, which knows whether a lesson was being opened or saved.
 */
const NO_ANSWER = 'Google Drive did not answer in time.';
/** Whether the file got there is not known, and is not said. Trying again would go the same way on the same link, so it is not offered. */
const TOO_SLOW = 'Google Drive did not answer in the time a file of this size is given. The connection may be too slow for it.';
const STOPPED = 'Google Drive stopped answering part way.';

/** As much of `fetch` as is used here. */
export type Fetch = (
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: Uint8Array; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  /** The answer as it comes, piece by piece. The browser gives none for an answer that has nothing in it. */
  body?: ReadableStream<Uint8Array> | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}>;

/** Drive's answer to a request, all of it. */
export interface Answer {
  headers: { get(name: string): string | null };
  bytes: Uint8Array;
}

/** What an answer says, read as JSON, or `null` if it is not JSON. */
export function saidIn(answer: Answer): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(answer.bytes));
  } catch {
    return null;
  }
}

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
  /** Drive said no, or could not be reached. `mayBeDone` when a file was being sent and Drive did not say what came of it: it may have the file all the same. */
  | { kind: 'failed'; message: string; mayBeDone?: true };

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
    return { kind: 'file', file: fileIn(saidIn(answer)) };
  });
}

/** Fetches what is in a file. */
export function contents(id: string, token: string, fetch: Fetch): Promise<{ kind: 'bytes'; bytes: Uint8Array } | Refusal> {
  return orRefusal(async () => {
    const answer = await ask(`${FILES}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, token, fetch);
    return { kind: 'bytes', bytes: answer.bytes };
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
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': file.mimeType }, body: bytes }, bytes.byteLength)
      : await ask(`${to}&uploadType=media`, token, fetch, { method: 'PATCH', headers: { 'Content-Type': file.mimeType }, body: bytes }, bytes.byteLength);
    return { kind: 'saved', file: fileIn(saidIn(sent), true) };
  });
}

/**
 * Makes a new file in a folder.
 *
 * As with saving over one, Drive is first asked for an address to send the file to. Should it give
 * none, the file and what it is called are sent together in the one asking.
 *
 * @param folderId the folder's ID, as the teacher chose it, or `root` for the top of My Drive
 * @param as what kind of file it is, a lesson unless it says, what the app sets on it for itself alone, to find it by, the ID it is to have, one Drive gave out for that, and the folder's key, if Drive gave one with it
 * @returns the file as Drive knows it
 */
export function create(
  name: string,
  folderId: string,
  bytes: Uint8Array,
  token: string,
  fetch: Fetch,
  as: { mimeType: string; appProperties?: Record<string, string>; id?: string; folderKey?: string } = { mimeType: LESSON_TYPE },
): Promise<{ kind: 'saved'; file: DriveFile } | Refusal> {
  const type = as.mimeType;
  const naming = keyFor({ id: folderId, key: as.folderKey });
  return orRefusal(async () => {
    const to = `${UPLOAD}?supportsAllDrives=true&fields=${FIELDS}`;
    const called = new TextEncoder().encode(JSON.stringify({
        ...(as.id ? { id: as.id } : {}),
        name,
        parents: [folderId],
        // A lesson's kind Drive knows by its name's ending, and it is sent as no more than that.
        ...(type === LESSON_TYPE ? {} : { mimeType: type }),
        ...(as.appProperties ? { appProperties: as.appProperties } : {}),
      }));
    const start = await ask(`${to}&uploadType=resumable`, token, fetch, {
      method: 'POST',
      headers: { ...naming, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(bytes.byteLength) },
      body: called,
    });
    const where = start.headers.get('Location');
    const sent = where
      ? await ask(where, token, fetch, { method: 'PUT', headers: { 'Content-Type': type }, body: bytes }, bytes.byteLength)
      : await ask(
          `${to}&uploadType=multipart`,
          token,
          fetch,
          {
            method: 'POST',
            headers: { ...naming, 'Content-Type': `multipart/related; boundary=${BOUNDARY}` },
            body: joined(
              new TextEncoder().encode(`--${BOUNDARY}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`),
              called,
              new TextEncoder().encode(`\r\n--${BOUNDARY}\r\nContent-Type: ${type}\r\n\r\n`),
              bytes,
              new TextEncoder().encode(`\r\n--${BOUNDARY}--`),
            ),
          },
          bytes.byteLength,
        );
    return { kind: 'saved', file: fileIn(saidIn(sent), true) };
  });
}

/**
 * Makes a new lesson file in a folder, and knows whether it was made though Drive's answer is lost.
 *
 * Drive is first asked for an ID, and the file is made with that ID. So when the making was sent and not
 * answered, Drive can be asked whether there is such a file, and one that was made is not made again.
 *
 * What cannot be known is whether a file that Drive says it does not have is still on its way to being made.
 *
 * @returns as `create` does, or `not-known` when Drive would not say whether the file was made
 */
export async function createOnce(name: string, folder: FolderNamed, bytes: Uint8Array, token: string, fetch: Fetch): Promise<{ kind: 'saved'; file: DriveFile } | Refusal | { kind: 'not-known' }> {
  const given = await orRefusal(async () => ({ kind: 'id' as const, id: idIn(saidIn(await ask(`${FILES}/generateIds?count=1&space=drive&type=files`, token, fetch))) }));
  if (given.kind !== 'id') return given;
  const made = await create(name, folder.id, bytes, token, fetch, { mimeType: LESSON_TYPE, id: given.id, folderKey: folder.key });
  // Refused, or not reached before the lesson was sent, it was not made.
  if (made.kind !== 'failed' || !made.mayBeDone) return made;
  const there = await about(given.id, token, fetch);
  if (there.kind === 'file') return { kind: 'saved', file: there.file };
  return there.kind === 'not-found' ? { kind: 'failed', message: made.message } : { kind: 'not-known' };
}

function idIn(body: unknown): string {
  const ids = (body as { ids?: unknown } | null)?.ids;
  const id = Array.isArray(ids) ? (ids[0] as unknown) : undefined;
  if (typeof id !== 'string' || id === '') throw new Refused({ kind: 'failed', message: 'Google Drive gave no ID for the new file.' });
  return id;
}

/**
 * What a request that names a folder carries where Drive gave a key with the folder: without it Drive may say
 * there is no such folder. It is as Google's guide has it: https://developers.google.com/workspace/drive/api/guides/resource-keys.
 */
const keyFor = ({ id, key }: FolderNamed): Record<string, string> => (key === undefined ? {} : { 'X-Goog-Drive-Resource-Keys': `${id}/${key}` });

/**
 * Whether a folder has a file of this name, among those the app may see: the ones made or opened with it. Drive
 * keeps two files of one name in one folder without a word, so it is for whoever makes one to ask.
 */
export function hasFile(name: string, folder: FolderNamed, token: string, fetch: Fetch): Promise<{ kind: 'looked'; has: boolean } | Refusal> {
  const quoted = name.replace(/[\\']/g, '\\$&');
  const query = new URLSearchParams({ q: `'${folder.id}' in parents and name = '${quoted}' and trashed = false`, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
  return orRefusal(async () => {
    const listed = saidIn(await ask(`${FILES}?${query}`, token, fetch, { headers: keyFor(folder) })) as { files?: unknown } | null;
    return { kind: 'looked', has: Array.isArray(listed?.files) && listed.files.length > 0 };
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
 * Asks Drive for something, and has all of its answer, or throws what Drive said instead. An asking that
 * Drive does not answer, or stops answering, is broken off, and is one that failed: see `SILENT_FOR`.
 *
 * @param sending how many bytes of a file the asking sends, for which Drive is given longer to begin its answer
 */
export async function ask(
  url: string,
  token: string,
  fetch: Fetch,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array } = {},
  sending = 0,
): Promise<Answer> {
  // Broken off, the browser fails the asking, or the reading of its answer, whichever is under way.
  const givenUp = new AbortController();
  let limit = setTimeout(() => givenUp.abort(), timeToSend(sending));
  /** Drive has said something, and has half a minute to say the next thing. */
  const heard = (): void => {
    clearTimeout(limit);
    limit = setTimeout(() => givenUp.abort(), SILENT_FOR);
  };
  const unsaid = sending > 0 ? { mayBeDone: true as const } : {};
  let response: Awaited<ReturnType<Fetch>> | undefined;
  let bytes: Uint8Array;
  try {
    response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` }, signal: givenUp.signal });
    heard();
    bytes = await wholeOf(response, heard);
  } catch {
    const message = response ? STOPPED : !givenUp.signal.aborted ? 'Google Drive could not be reached.' : sending > 0 ? TOO_SLOW : NO_ANSWER;
    throw new Refused({ kind: 'failed', message, ...unsaid });
  } finally {
    clearTimeout(limit);
  }
  if (response.status === 401) throw new Refused({ kind: 'signed-out' });
  if (response.status === 404) throw new Refused({ kind: 'not-found' });
  const answer = { headers: response.headers, bytes };
  if (!response.ok) throw new Refused({ kind: 'failed', message: messageIn(saidIn(answer)) ?? `Google Drive said no (${response.status}).`, ...(response.status >= 500 ? unsaid : {}) });
  return answer;
}

/**
 * All of an answer, read as it comes.
 *
 * @param heard called as each piece of it comes
 */
async function wholeOf(response: Awaited<ReturnType<Fetch>>, heard: () => void): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const pieces: Uint8Array[] = [];
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return joined(...pieces);
    pieces.push(value);
    heard();
  }
}

/**
 * The file that an answer of Drive's tells of.
 *
 * @param sent whether it answers the sending of a file. One that tells of none then leaves it unsaid what came of that, as no answer does.
 */
function fileIn(body: unknown, sent = false): DriveFile {
  const { id, name, mimeType, headRevisionId, modifiedTime, capabilities, trashed, sha256Checksum } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof id !== 'string' || typeof name !== 'string') throw new Refused({ kind: 'failed', message: 'Google Drive gave an answer that was not a file.', ...(sent ? { mayBeDone: true } : {}) });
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
