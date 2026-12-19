/**
 * The lessons in a folder in Google Drive: the `.op` files directly in it.
 *
 * The server's sign-in reaches only the files the OpenPresent app made or
 * was given (the `drive.file` scope), and the store reaches only the lesson
 * files in its one folder of those. The folder is named by its id, given
 * when the server starts. Nothing a caller sends is made into a request
 * until it is known to be an id of the kind Drive gives out, and no file is
 * read or saved over until Drive has said that it is in that folder, not in
 * the bin, and a lesson.
 *
 * A lesson's id is its file's id in Drive, which stays the same when it is
 * renamed or moved. Its revision is the MD5 of its bytes, which Drive keeps
 * for each file and the store checks every read against: so a lesson is the
 * same revision for as long as it is the same bytes, as it is in a folder on
 * this Mac, and a read cut short or changed on the way is never taken for
 * the lesson.
 *
 * Drive takes no condition on a save: it saves whatever it is sent over
 * whatever the file holds. So the revision is looked at just before the
 * lesson is sent, and Drive's list of the lesson's versions just after: a
 * save that came between is still saved over, but the caller is told, and
 * what it held is in the lesson's version history.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { createHash } from 'node:crypto';
import { UsageError } from '../cli/engine.ts';
import { NoAnswer, TRIES, answerless, isPassing, reasonIn, waitToTryAgain } from './google.ts';
import type { GoogleAccess, Request } from './google.ts';
import { Unavailable, checkNewName, isListedName, nameTaken, notThatRevision, notThere } from './store.ts';
import type { LessonStore, MadeLesson, ReadLesson, Saved, StoredLesson } from './store.ts';

export interface DriveOptions {
  /** The id of the folder the lessons are in. */
  folder: string;
  access: GoogleAccess;
  /** Where Drive's API is, without its path. */
  drive: string;
  /** The longest anything asked of the store may take, in seconds, asking Drive again included. */
  seconds: number;
  /** The largest lesson read, in bytes. */
  maxBytes: number;
}

/** What Drive's ids are made of. Anything else sent as an id is no lesson's, and is never put in a request. */
const ID = /^[A-Za-z0-9_-]{1,200}$/;
const FOLDER = 'application/vnd.google-apps.folder';
/** Folders, shortcuts, Google Docs and the rest of Google's own kinds of file, none of which is a lesson file. */
const isGoogleKind = (mimeType: string): boolean => mimeType.startsWith('application/vnd.google-apps.');
/** What is asked of a file before it is read or saved over. */
const FILE_FIELDS = 'id,name,mimeType,parents,trashed,size,md5Checksum,headRevisionId';
/** What is asked of a file just saved. */
const SAVED_FIELDS = 'id,name,parents,md5Checksum,headRevisionId';
/** The most pages of a folder's list read: a thousand files to a page. */
const MOST_PAGES = 20;

const md5Of = (bytes: Uint8Array): string => createHash('md5').update(bytes).digest('hex');
/** Two names that are one on a Mac's disk, where a lesson may be saved from Drive. */
const sameName = (a: string, b: string): boolean => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();

/** A file, as much of it as Drive was asked for. */
interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
  size?: string;
  md5Checksum?: string;
  headRevisionId?: string;
  /** Set only for a file in a shared drive. */
  driveId?: string;
}

/** A lesson file in the folder, as Drive says it is now. */
interface LessonFile extends DriveFile {
  size: string;
  md5Checksum: string;
  headRevisionId: string;
}

/** A fault: Drive refused what it should not have, in a way nothing in what was asked explains. What it said is kept for the fault log. */
async function failure(what: string, response: Response): Promise<Error> {
  const { reason, message } = await reasonIn(response);
  return new Error(`Google Drive answered ${response.status} ${reason} when the server went to ${what}: ${message}`);
}

export class DriveStore implements LessonStore {
  private readonly folder: string;
  private readonly access: GoogleAccess;
  private readonly drive: string;
  private readonly seconds: number;
  private readonly maxBytes: number;
  readonly where: string;

  private constructor(options: DriveOptions) {
    this.folder = options.folder;
    this.access = options.access;
    this.drive = options.drive;
    this.seconds = options.seconds;
    this.maxBytes = options.maxBytes;
    // A lesson's id is its file's id in Drive, so this and the id say which file a change went to.
    this.where = `the Google Drive folder ${options.folder}`;
  }

  /**
   * The store on a folder, which is not looked at yet: see `checkFolder`.
   * Listing and making look at it each time, as it may be put in the bin or
   * stop being shared at any time; reading and saving look at the lesson's
   * own file, which must be in it.
   */
  static on(options: DriveOptions): DriveStore {
    if (!ID.test(options.folder)) throw new UsageError(`"${options.folder}" is not the id of a folder in Google Drive. It is the last part of the folder's address in Drive, after folders/.`);
    return new DriveStore(options);
  }

  /** When what is asked now must be done by. */
  private deadline(): number {
    return Date.now() + this.seconds * 1000;
  }

  /**
   * Asks Drive whether the folder is one the server can see, is a folder,
   * and is not in the bin, and gives back its name. Under `drive.file` it
   * can see a folder only once the app has been given it, as by choosing
   * it in Google's window to save a lesson into. A folder in a shared
   * drive is refused: its files are the drive's and not the owner's, and the
   * server is not built or tested for them.
   */
  async checkFolder(by = this.deadline()): Promise<string> {
    const what = 'find the folder the lessons are in';
    const url = `${this.drive}/drive/v3/files/${this.folder}?fields=id,name,mimeType,trashed,driveId&supportsAllDrives=true`;
    const found = (await this.json(what, { url }, by)) as DriveFile | null;
    if (!found) {
      throw new UsageError(
        `The server cannot see the Google Drive folder ${this.folder}. Its sign-in reaches only what the OpenPresent app made or was given, and the app has not been given that folder. In OpenPresent, save a lesson to Google Drive into that folder, choosing it in Google's window, and ask again. Or the id is not the folder's: it is the last part of the folder's address in Drive, after folders/.`,
      );
    }
    if (found.mimeType !== FOLDER) throw new UsageError(`${this.folder} in Google Drive is ${JSON.stringify(found.name)}, which is a file and not a folder.`);
    if (found.trashed) throw new UsageError(`The Google Drive folder ${JSON.stringify(found.name)} is in the bin. Take it out of the bin, or name another.`);
    if (found.driveId) {
      throw new UsageError(`The Google Drive folder ${JSON.stringify(found.name)} is in a shared drive, and the server keeps lessons only in a folder in My Drive. Name a folder in My Drive.`);
    }
    return found.name;
  }

  /**
   * What Drive gives back as JSON for a request, asked again if it stops part
   * way, or null if Drive has no such file the server can see.
   */
  private async json(what: string, request: Request, by: number): Promise<unknown> {
    const tried: string[] = [];
    for (let tries = 0; tries < TRIES; tries += 1) {
      if (tries > 0 && !(await waitToTryAgain(tries, this.access.firstWait, by))) break;
      const response = await this.access.ask(what, request, by);
      if (response.status === 404) return null;
      if (!response.ok) throw await failure(what, response);
      try {
        return await response.json();
      } catch (error) {
        tried.push(`the answer stopped part way: ${answerless(error)}`);
      }
    }
    throw new Unavailable(`Google Drive's answers stopped part way, so the server could not ${what}. Ask again in a while.`, `${what}: ${tried.join('; ')}`);
  }

  /** Every file directly in the folder that is not in the bin and that the server can see. */
  private async children(by: number): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let page: string | undefined;
    for (let pages = 0; pages < MOST_PAGES; pages += 1) {
      const url = new URL(`${this.drive}/drive/v3/files`);
      // The folder's id is one of Drive's, so nothing in it can end the quotes.
      url.searchParams.set('q', `'${this.folder}' in parents and trashed = false`);
      url.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType)');
      url.searchParams.set('pageSize', '1000');
      if (page) url.searchParams.set('pageToken', page);
      const listed = (await this.json('list the lessons', { url: url.toString() }, by)) as { files?: DriveFile[]; nextPageToken?: string } | null;
      if (!listed) throw new Error('Google Drive said the folder the lessons are in is not there, when the server went to list it.');
      files.push(...(listed.files ?? []));
      if (!listed.nextPageToken) return files;
      page = listed.nextPageToken;
    }
    throw new UsageError(`The Google Drive folder the lessons are in has more than ${MOST_PAGES * 1000} files in it, which is more than the server lists.`);
  }

  /** The lesson files in the folder now, by name and then by id: two of one name are both listed, each by its own id. */
  private async lessons(by: number): Promise<StoredLesson[]> {
    return (await this.children(by))
      .filter((file) => !isGoogleKind(file.mimeType) && isListedName(file.name))
      .map((file) => ({ id: file.id, name: file.name }))
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  }

  async list(): Promise<StoredLesson[]> {
    const by = this.deadline();
    await this.checkFolder(by);
    return this.lessons(by);
  }

  /** A lesson file in the folder, as Drive says it is now: never a file of the id outside it, binned or not a lesson. */
  private async lessonFile(id: string, by: number): Promise<LessonFile> {
    if (!ID.test(id)) throw notThere(id);
    const file = (await this.json('look at the lesson', { url: `${this.drive}/drive/v3/files/${id}?fields=${FILE_FIELDS}` }, by)) as DriveFile | null;
    if (
      !file ||
      file.id !== id ||
      !file.parents?.includes(this.folder) ||
      file.trashed !== false ||
      isGoogleKind(file.mimeType) ||
      !isListedName(file.name) ||
      typeof file.size !== 'string' ||
      typeof file.md5Checksum !== 'string' ||
      typeof file.headRevisionId !== 'string'
    ) {
      throw notThere(id);
    }
    return file as LessonFile;
  }

  /** The bytes of a file, or why they could not be had whole: no more are taken than Drive says it holds. */
  private async download(file: LessonFile, by: number): Promise<Uint8Array | string> {
    const response = await this.access.ask(`read ${file.name}`, { url: `${this.drive}/drive/v3/files/${file.id}?alt=media`, large: true }, by);
    if (response.status === 404) throw notThere(file.id);
    // Drive's documents name no address it sends a download on to, so none is followed with the sign-in: where it was sent is logged, without the rest of the address.
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const to = response.headers.get('location');
      let host = 'no address';
      try {
        host = to ? new URL(to, this.drive).host : host;
      } catch {
        host = 'an address that is not one';
      }
      throw new Error(`Google Drive sent the download of ${file.name} on to ${host}, with ${response.status}, and the server follows no download elsewhere.`);
    }
    if (!response.ok) throw await failure(`read ${file.name}`, response);
    const size = Number(file.size);
    const whole = new Uint8Array(size);
    let at = 0;
    const reader = response.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (at + value.byteLength > size) {
          await reader.cancel();
          return `more came than the ${size} bytes Drive said it holds`;
        }
        whole.set(value, at);
        at += value.byteLength;
      }
    } catch (error) {
      return `it stopped after ${at} of ${size} bytes: ${answerless(error)}`;
    }
    return at === size ? whole : `it stopped after ${at} of ${size} bytes`;
  }

  async read(id: string): Promise<ReadLesson> {
    const by = this.deadline();
    const tried: string[] = [];
    let name = id;
    for (let tries = 0; tries < 3; tries += 1) {
      const file = await this.lessonFile(id, by);
      name = file.name;
      // Refused before any of it comes: Drive says how large it is.
      if (Number(file.size) > this.maxBytes) {
        throw new UsageError(`${file.name} is ${file.size} bytes, and the server reads no lesson larger than ${this.maxBytes} bytes, so it was not read.`);
      }
      const bytes = await this.download(file, by);
      if (typeof bytes !== 'string' && md5Of(bytes) === file.md5Checksum) return { id, name: file.name, bytes, revision: file.md5Checksum };
      // Cut short, or saved again while it came: what it is now is asked again.
      tried.push(typeof bytes === 'string' ? bytes : 'what came was not what Drive said the file holds');
      if (Date.now() >= by) break;
    }
    throw new Unavailable(`${name} came from Google Drive cut short, or other than Drive said it was, each time it was asked for, so it was not read. Ask again in a while.`, `reading ${id}: ${tried.join('; ')}`);
  }

  /** Asks Drive where to send a file, and gives back the address. Asking for one changes nothing in Drive, so it is asked again as need be. */
  private async uploadAt(what: string, request: Request, by: number, missing: () => UsageError): Promise<string> {
    const response = await this.access.ask(what, request, by);
    if (response.status === 404) throw missing();
    if (!response.ok) throw await failure(what, response);
    await response.body?.cancel();
    const at = response.headers.get('location');
    if (!at || !at.startsWith(`${this.drive}/upload/`)) throw new Error(`Google Drive gave no address in its own API to send the file to, when the server went to ${what}.`);
    return at;
  }

  /**
   * Sends a file to the address Drive gave for it, and gives back the file
   * as Drive then has it. An answer that does not come is asked after, as
   * Drive has an address answer how much of what was sent it has, and
   * whether all of it was saved: what has not come is sent again. Throws
   * `unknown` if that cannot be found out in time.
   */
  private async send(what: string, at: string, given: Uint8Array, by: number, unknown: (detail: string) => Unavailable): Promise<DriveFile> {
    // Bytes of their own, which fetch takes as they are wherever they came from.
    const bytes = new Uint8Array(given);
    const size = bytes.byteLength;
    const tried: string[] = [];
    let from: number | null = 0;
    for (let tries = 0; tries < TRIES + 2; tries += 1) {
      if (tries > 0 && !(await waitToTryAgain(tries, this.access.firstWait, by))) break;
      const asking = from === null;
      const request: Request = asking
        ? { url: at, method: 'PUT', headers: { 'content-range': `bytes */${size}` } }
        : { url: at, method: 'PUT', headers: { 'content-range': `bytes ${from}-${size - 1}/${size}` }, body: bytes.subarray(from!), large: true };
      let response: Response;
      try {
        response = await this.access.once(request, by);
      } catch (error) {
        // Without an answer, what Drive has of it is asked.
        if (error instanceof NoAnswer) {
          tried.push(error.message);
          from = null;
          continue;
        }
        if (tries === 0) throw error;
        throw unknown(`${what}: ${tried.join('; ')}; then ${error instanceof Error ? error.message : String(error)}`);
      }
      if (response.ok) {
        try {
          return (await response.json()) as DriveFile;
        } catch (error) {
          tried.push(`the answer stopped part way: ${answerless(error)}`);
          from = null;
          continue;
        }
      }
      if (response.status === 308) {
        // All of it that has not come yet is sent, from the byte after the last that came.
        const end = /^bytes=0-(\d+)$/.exec(response.headers.get('range') ?? '')?.[1];
        from = end === undefined ? 0 : Number(end) + 1;
        await response.body?.cancel();
        continue;
      }
      const { reason, message } = await reasonIn(response);
      tried.push(`${response.status} ${reason}`);
      if (isPassing(response.status, reason)) {
        from = null;
        continue;
      }
      // An address Drive has forgotten was never saved to: what is saved, it remembers.
      if (response.status === 404 || response.status === 410) {
        throw new Unavailable(`Google Drive lost what was being sent part way, so the server could not ${what}, and nothing was saved. Ask again.`, `${what}: ${tried.join('; ')}`);
      }
      if (reason === 'storageQuotaExceeded') throw new UsageError(`The Google Drive the lessons are in is full, so the server could not ${what}, and nothing was saved.`);
      if (response.status === 403) throw new UsageError(`Google Drive would not let the server ${what}, so nothing was saved: ${message}`);
      throw new Error(`Google Drive answered ${response.status} ${reason} when the server went to ${what}: ${message}`);
    }
    throw unknown(`${what}: ${tried.join('; ')}`);
  }

  /** A file as Drive has it once saved: as the answer to the saving says, or as Drive is asked if that does not say all. */
  private async asSaved(file: DriveFile, by: number): Promise<DriveFile> {
    if (typeof file.md5Checksum === 'string' && typeof file.headRevisionId === 'string' && Array.isArray(file.parents)) return file;
    if (typeof file.id !== 'string' || !ID.test(file.id)) throw new Error('Google Drive gave no id of its own for a file just saved.');
    const now = (await this.json(`look at ${file.name} once saved`, { url: `${this.drive}/drive/v3/files/${file.id}?fields=${SAVED_FIELDS}` }, by)) as DriveFile | null;
    if (!now) throw new Error(`Google Drive says ${file.name}, just saved, is not there.`);
    return now;
  }

  /**
   * Whether the version before the one just saved is the one looked at just
   * before it was sent: if another came between, the caller is told. Asked
   * after the save, it cannot cost it.
   */
  private async cameBetween(file: LessonFile, saved: string, by: number): Promise<string | undefined> {
    try {
      const versions: string[] = [];
      let page: string | undefined;
      for (let pages = 0; pages < MOST_PAGES; pages += 1) {
        const url = new URL(`${this.drive}/drive/v3/files/${file.id}/revisions`);
        url.searchParams.set('fields', 'nextPageToken,revisions(id)');
        url.searchParams.set('pageSize', '1000');
        if (page) url.searchParams.set('pageToken', page);
        const listed = (await this.json(`look at the versions of ${file.name}`, { url: url.toString() }, by)) as { revisions?: Array<{ id: string }>; nextPageToken?: string } | null;
        versions.push(...(listed?.revisions ?? []).map((revision) => revision.id));
        if (!listed?.nextPageToken) break;
        page = listed.nextPageToken;
      }
      const at = versions.indexOf(saved);
      if (at > 0 && versions[at - 1] === file.headRevisionId) return undefined;
      if (at > 0) {
        return `Another save of ${file.name} came in Drive at the same moment as this one, just before it, and this one was saved over it. What that save held is not in the lesson now: it is in the lesson's version history in Google Drive (Manage versions), which keeps it for 30 days.`;
      }
    } catch {
      // Not known, which is said.
    }
    return `It could not be found out whether another save of ${file.name} came in Drive at the same moment as this one. If one did, what it held is in the lesson's version history in Google Drive (Manage versions).`;
  }

  async replace(id: string, bytes: Uint8Array, revision: string): Promise<Saved> {
    const by = this.deadline();
    const was = await this.lessonFile(id, by);
    if (was.md5Checksum !== revision) throw notThatRevision(was.name, revision);
    const what = `save ${was.name}`;
    const at = await this.uploadAt(
      what,
      {
        url: `${this.drive}/upload/drive/v3/files/${id}?uploadType=resumable&fields=${SAVED_FIELDS}`,
        method: 'PATCH',
        headers: { 'x-upload-content-type': was.mimeType, 'x-upload-content-length': String(bytes.byteLength) },
      },
      by,
      () => notThere(id),
    );
    // Looked at again, as late as can be, as Drive takes no condition on a save.
    const now = await this.lessonFile(id, by);
    if (now.md5Checksum !== revision) throw notThatRevision(now.name, revision);
    const answered = await this.send(
      what,
      at,
      bytes,
      by,
      (detail) =>
        new Unavailable(
          `It is not known whether ${now.name} was saved: Google Drive's answer was lost, and it could not be asked again in time. Describe the lesson to see. If it is still the revision the change was sent with, the change was not saved, and it can be sent again as it was. If it was saved, sending it again is refused as not that revision, so a change is never made twice.`,
          detail,
        ),
    );
    const saved = await this.asSaved(answered, by);
    if (saved.md5Checksum !== md5Of(bytes) || typeof saved.headRevisionId !== 'string') {
      throw new Error(`Google Drive says ${now.name} holds other than what was sent, as it was saved: its MD5 is ${saved.md5Checksum}.`);
    }
    const note = await this.cameBetween(now, saved.headRevisionId, by);
    return { revision: saved.md5Checksum, ...(note ? { note } : {}) };
  }

  async create(name: string, bytes: Uint8Array): Promise<MadeLesson> {
    checkNewName(name);
    const by = this.deadline();
    await this.checkFolder(by);
    // A name that is taken in other capitals is taken: on a Mac's disk, the two are one file.
    const taken = async (): Promise<StoredLesson[]> => (await this.lessons(by)).filter((lesson) => sameName(lesson.name, name));
    if ((await taken()).length > 0) throw nameTaken(name);
    const what = `make ${name}`;
    const at = await this.uploadAt(
      what,
      {
        url: `${this.drive}/upload/drive/v3/files?uploadType=resumable&fields=${SAVED_FIELDS}`,
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/octet-stream', 'x-upload-content-length': String(bytes.byteLength) },
        body: JSON.stringify({ name, parents: [this.folder] }),
      },
      by,
      () => new UsageError('Google Drive says the folder the lessons are in is not there, so nothing was made.'),
    );
    // Looked at again, as late as can be, as Drive would make a second file of the name.
    if ((await taken()).length > 0) throw nameTaken(name);
    const answered = await this.send(
      what,
      at,
      bytes,
      by,
      (detail) =>
        new Unavailable(
          `It is not known whether ${name} was made: Google Drive's answer was lost, and it could not be asked again in time. List the lessons to see. If ${name} is not there, it was not made, and it can be made again as it was. If it was, making it again is refused as a name that is taken, so it is never made twice.`,
          detail,
        ),
    );
    const made = await this.asSaved(answered, by);
    if (made.md5Checksum !== md5Of(bytes) || !made.parents?.includes(this.folder)) {
      throw new Error(`Google Drive says ${name}, as it was made, holds other than what was sent or is not in the folder.`);
    }
    let note: string | undefined;
    try {
      if ((await taken()).some((lesson) => lesson.id !== made.id)) {
        note = `Another lesson called ${name} was made in the folder at the same moment as this one. Both are kept, each with its own id: list_lessons gives both.`;
      }
    } catch {
      note = `It could not be found out whether another lesson called ${name} was made in the folder at the same moment as this one. list_lessons gives every lesson there is.`;
    }
    return { id: made.id, name, revision: made.md5Checksum, ...(note ? { note } : {}) };
  }
}
