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
import { NoAnswer, SignedOut, TRIES, answerless, isPassing, reasonIn, sentOnTo, waitToTryAgain } from './google.ts';
import type { GoogleAccess, Request } from './google.ts';
import { Unavailable, checkNewName, isListedName, nameTaken, notThatRevision, notThere } from './store.ts';
import type { LessonStore, ReadLesson, StoredLesson } from './store.ts';
import type { Outcome, Told } from './outcome.ts';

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

/** How a sending went: saved, as Drive answered; lost, as Drive said the address had run out; or not known. */
type Sent =
  /** Saved, as Drive's answer to the sending said, or to asking how it went (`asked`), which says what the file is now. */
  | { kind: 'saved'; file: Partial<DriveFile>; asked: boolean }
  | { kind: 'lost'; detail: string }
  | { kind: 'unknown'; detail: string; signedOut: SignedOut | null };

/** Why something could not be found out from Drive, for the fault log, and the sign-in turned down, if that was why. */
interface Failed {
  failed: string;
  signedOut: SignedOut | null;
}

/** What Drive holds of a file once it was sent. */
type Look = { file: DriveFile } | { gone: true } | Failed;

/** That the server must be signed in again, if a sign-in was turned down. */
const signingInAgain = (signedOut: SignedOut | null): Told[] => (signedOut ? [{ of: 'signIn', words: signedOut.message }] : []);

/**
 * Drive's own answer to the sending says what it saved: an MD5 there that is
 * not that of what was sent is a fault. An answer to asking how it went says
 * what the file is now, which another save may have changed since.
 */
function checkAnswer(sent: { file: Partial<DriveFile>; asked: boolean }, ours: string, name: string): void {
  if (!sent.asked && typeof sent.file.md5Checksum === 'string' && sent.file.md5Checksum !== ours) {
    throw new Error(`Google Drive says ${name}, as it was saved, holds other than what was sent: its MD5 is ${sent.file.md5Checksum}.`);
  }
}

/** A version of a file, as Drive lists it. */
interface Version {
  id: string;
  md5Checksum?: string;
  modifiedTime?: string;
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

  /** The lesson files in the folder now. */
  private async lessonFiles(by: number): Promise<DriveFile[]> {
    return (await this.children(by)).filter((file) => !isGoogleKind(file.mimeType) && isListedName(file.name));
  }

  /** The lesson files in the folder now, by name and then by id: two of one name are both listed, each by its own id. */
  async list(): Promise<StoredLesson[]> {
    const by = this.deadline();
    await this.checkFolder(by);
    return (await this.lessonFiles(by))
      .map((file) => ({ id: file.id, name: file.name }))
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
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
    const elsewhere = sentOnTo(response, this.drive);
    if (elsewhere !== null) {
      await response.body?.cancel();
      throw new Error(`Google Drive sent the download of ${file.name} on to ${elsewhere}, with ${response.status}, and the server follows no download elsewhere.`);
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
   * Sends a file to the address Drive gave for it. An answer that does not
   * come is asked after, as the address answers how much of what was sent
   * Drive has, and whether all of it was saved: what has not come is sent
   * again. Drive refusing before anything could have been saved is thrown as
   * a refusal; anything after which it may or may not have been saved is
   * given back as such, for the caller to look at what Drive holds.
   */
  private async send(what: string, at: string, given: Uint8Array, by: number): Promise<Sent> {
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
        // Nothing was sent yet the first time: after that, what was sent may have been saved.
        if (tries === 0) throw error;
        return { kind: 'unknown', detail: `${what}: ${tried.join('; ')}; then ${error instanceof Error ? error.message : String(error)}`, signedOut: error instanceof SignedOut ? error : null };
      }
      if (response.ok) {
        try {
          return { kind: 'saved', file: (await response.json()) as Partial<DriveFile>, asked: asking };
        } catch (error) {
          tried.push(`the answer stopped part way: ${answerless(error)}`);
          from = null;
          continue;
        }
      }
      if (response.status === 308) {
        // All of it that has not come yet is sent, from the byte after the last that came. If all of it came,
        // which says it is not saved yet, Drive is asked again how it went: there is nothing more to send.
        const end = /^bytes=0-(\d+)$/.exec(response.headers.get('range') ?? '')?.[1];
        from = end === undefined ? 0 : Number(end) + 1 >= size ? null : Number(end) + 1;
        await response.body?.cancel();
        tried.push(`308 with ${end === undefined ? 'none' : Number(end) + 1} of ${size} bytes come`);
        continue;
      }
      const { reason, message } = await reasonIn(response);
      tried.push(`${response.status} ${reason}`);
      if (isPassing(response.status, reason)) {
        from = null;
        continue;
      }
      // Drive says only that the address has run out, and has to be begun again: what was sent before may be saved.
      if (response.status === 404 || response.status === 410 || tries > 0) return { kind: 'lost', detail: `${what}: ${tried.join('; ')}` };
      if (reason === 'storageQuotaExceeded') throw new UsageError(`The Google Drive the lessons are in is full, so the server could not ${what}, and nothing was saved.`);
      if (response.status === 403) throw new UsageError(`Google Drive would not let the server ${what}, so nothing was saved: ${message}`);
      throw new Error(`Google Drive answered ${response.status} ${reason} when the server went to ${what}: ${message}`);
    }
    return { kind: 'unknown', detail: `${what}: ${tried.join('; ')}`, signedOut: null };
  }

  /**
   * What Drive holds of a file once it was sent: as the answer to the
   * sending says, if it says it all, or as Drive is asked, again for a while
   * if it does not give its MD5 yet; none, if Drive has no such file; or why
   * it could not be looked at. However that goes, it is no fault of the
   * call: what was sent is known to be saved, or the look says it is not known.
   */
  private async look(id: string, answered: Partial<DriveFile> | null, by: number): Promise<Look> {
    if (answered && answered.id === id && typeof answered.md5Checksum === 'string' && typeof answered.headRevisionId === 'string' && Array.isArray(answered.parents)) return { file: answered as DriveFile };
    try {
      for (let tries = 0; ; tries += 1) {
        if (tries > 0 && !(await waitToTryAgain(tries, this.access.firstWait, by))) break;
        const now = (await this.json('look at the lesson once saved', { url: `${this.drive}/drive/v3/files/${id}?fields=${SAVED_FIELDS}` }, by)) as DriveFile | null;
        if (!now) return { gone: true };
        if (typeof now.md5Checksum === 'string' && typeof now.headRevisionId === 'string') return { file: now };
      }
      return { failed: `Drive gave no MD5 for ${id} for as long as it was asked`, signedOut: null };
    } catch (error) {
      return { failed: error instanceof Unavailable ? error.detail : error instanceof Error ? error.message : String(error), signedOut: error instanceof SignedOut ? error : null };
    }
  }

  /** The versions of a lesson Drive lists, oldest first, by when each was made; or why they could not be listed. */
  private async versions(file: LessonFile, by: number): Promise<Version[] | Failed> {
    try {
      const versions: Version[] = [];
      let page: string | undefined;
      for (let pages = 0; pages < MOST_PAGES; pages += 1) {
        const url = new URL(`${this.drive}/drive/v3/files/${file.id}/revisions`);
        url.searchParams.set('fields', 'nextPageToken,revisions(id,md5Checksum,modifiedTime)');
        url.searchParams.set('pageSize', '1000');
        if (page) url.searchParams.set('pageToken', page);
        const listed = (await this.json(`look at the versions of ${file.name}`, { url: url.toString() }, by)) as { revisions?: Version[]; nextPageToken?: string } | null;
        if (!listed) return { failed: `Drive says ${file.id} has no versions to list`, signedOut: null };
        versions.push(...(listed.revisions ?? []));
        if (!listed.nextPageToken) break;
        page = listed.nextPageToken;
      }
      // Drive does not say in which order it lists them: they are put in the order they were made.
      return versions.sort((a, b) => (a.modifiedTime ?? '').localeCompare(b.modifiedTime ?? ''));
    } catch (error) {
      return { failed: error instanceof Unavailable ? error.detail : error instanceof Error ? error.message : String(error), signedOut: error instanceof SignedOut ? error : null };
    }
  }

  /**
   * Whether another save came between the version looked at last and this
   * one's, as the versions say: only when both are among them, in that
   * order, is it known.
   */
  private static between(versions: Version[] | Failed, looked: string, ours: string): Told[] {
    if (!Array.isArray(versions)) return [{ of: 'notFoundOut' }, ...signingInAgain(versions.signedOut)];
    const ids = versions.map((each) => each.id);
    const checked = ids.indexOf(looked);
    const at = ids.indexOf(ours);
    if (checked < 0 || at <= checked) return [{ of: 'notFoundOut' }];
    return at === checked + 1 ? [] : [{ of: 'cameBefore' }];
  }

  async replace(id: string, bytes: Uint8Array, revision: string): Promise<Outcome> {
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
    const before = await this.lessonFile(id, by);
    if (before.md5Checksum !== revision) throw notThatRevision(before.name, revision);
    const name = before.name;
    const ours = md5Of(bytes);
    const changed = (told: Told[], detail: string): Outcome => ({ changed: 'yes', id, name, revision: ours, told, detail });
    const notKnown = (detail: string, signedOut: SignedOut | null): Outcome => ({ changed: 'not known', id, name, revision: null, told: signingInAgain(signedOut), detail });

    const sent = await this.send(what, at, bytes, by);
    if (sent.kind === 'unknown') return notKnown(sent.detail, sent.signedOut);
    if (sent.kind === 'saved') {
      checkAnswer(sent, ours, name);
      const detail = `${what}: saved`;
      const look = await this.look(id, sent.file, by);
      if (!('file' in look)) return changed([{ of: 'notLookedAt' }, ...signingInAgain('failed' in look ? look.signedOut : null)], `${detail}; then ${'failed' in look ? look.failed : 'Drive says the file is not there'}`);
      // Saved, as Drive said: holding other bytes now, it was saved over since.
      if (look.file.md5Checksum !== ours) return changed([{ of: 'savedOver' }], detail);
      return changed(DriveStore.between(await this.versions(before, by), before.headRevisionId, look.file.headRevisionId!), detail);
    }
    // Lost: what Drive holds now, and the versions since the one looked at, say whether it was saved.
    const look = await this.look(id, null, by);
    if (!('file' in look)) return notKnown(`${sent.detail}; then ${'failed' in look ? look.failed : 'Drive says the file is not there'}`, 'failed' in look ? look.signedOut : null);
    if (look.file.md5Checksum === ours) return changed(DriveStore.between(await this.versions(before, by), before.headRevisionId, look.file.headRevisionId!), sent.detail);
    const versions = await this.versions(before, by);
    if (!Array.isArray(versions)) return notKnown(`${sent.detail}; then ${versions.failed}`, versions.signedOut);
    const checked = versions.findIndex((each) => each.id === before.headRevisionId);
    // Without the one looked at among them, which versions came since is not known, and none is taken for it.
    if (checked < 0) return notKnown(`${sent.detail}; then the version looked at is not among those Drive lists`, null);
    if (versions.slice(checked + 1).some((each) => each.md5Checksum === ours)) return changed([{ of: 'savedOver' }], sent.detail);
    return { changed: 'no', id, name, revision: null, told: [], detail: sent.detail };
  }

  /**
   * An id Drive gives out for a file to be made with, which it makes a file
   * with once at most: so a lesson whose answer was lost can be looked for
   * by it, and no other file be taken for it.
   */
  private async newId(what: string, by: number): Promise<string> {
    const given = (await this.json(what, { url: `${this.drive}/drive/v3/files/generateIds?count=1&space=drive&type=files` }, by)) as { ids?: unknown[] } | null;
    const id = given?.ids?.[0];
    if (typeof id !== 'string' || !ID.test(id)) throw new Error(`Google Drive gave no id to make a file with, when the server went to ${what}.`);
    return id;
  }

  async create(name: string, bytes: Uint8Array): Promise<Outcome> {
    checkNewName(name);
    const by = this.deadline();
    await this.checkFolder(by);
    // A name that is taken in other capitals is taken: on a Mac's disk, the two are one file.
    const taken = async (): Promise<DriveFile[]> => (await this.lessonFiles(by)).filter((lesson) => sameName(lesson.name, name));
    if ((await taken()).length > 0) throw nameTaken(name);
    const what = `make ${name}`;
    const chosen = await this.newId(what, by);
    const at = await this.uploadAt(
      what,
      {
        url: `${this.drive}/upload/drive/v3/files?uploadType=resumable&fields=${SAVED_FIELDS}`,
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': 'application/octet-stream', 'x-upload-content-length': String(bytes.byteLength) },
        body: JSON.stringify({ id: chosen, name, parents: [this.folder] }),
      },
      by,
      () => new UsageError('Google Drive says the folder the lessons are in is not there, so nothing was made.'),
    );
    // Looked at again, as late as can be, as Drive would make a second file of the name.
    if ((await taken()).length > 0) throw nameTaken(name);
    const ours = md5Of(bytes);
    const notKnown = (detail: string, signedOut: SignedOut | null): Outcome => ({ changed: 'not known', id: null, name, revision: null, told: signingInAgain(signedOut), detail });
    /** Made, under an id: with whether another of the name was made at the same moment. */
    const made = async (id: string, told: Told[], detail: string): Promise<Outcome> => {
      let twins: Told[];
      try {
        twins = (await taken()).some((lesson) => lesson.id !== id) ? [{ of: 'twin' }] : [];
      } catch (error) {
        twins = [{ of: 'twinNotFoundOut' }, ...signingInAgain(error instanceof SignedOut ? error : null)];
      }
      return { changed: 'yes', id, name, revision: ours, told: [...told, ...twins], detail };
    };
    /** What the file of an id holds, once made: a file that is not what was sent, or not in the folder, is a fault. */
    const checkMade = (file: DriveFile): void => {
      if (!file.parents?.includes(this.folder)) throw new Error(`Google Drive says ${name}, as it was made, is not in the folder.`);
    };

    const sent = await this.send(what, at, bytes, by);
    if (sent.kind === 'unknown') return notKnown(sent.detail, sent.signedOut);
    if (sent.kind === 'saved') {
      checkAnswer(sent, ours, name);
      const detail = `${what}: saved`;
      // The id Drive's answer gives is the lesson's, whatever was asked for: Drive does not say that it keeps to the one asked.
      const answered = typeof sent.file.id === 'string' && ID.test(sent.file.id) ? sent.file.id : null;
      const look = await this.look(answered ?? chosen, answered ? sent.file : null, by);
      if (!answered) {
        // No id in the answer: the one asked for, if Drive made it with that.
        if ('file' in look && look.file.md5Checksum === ours) {
          checkMade(look.file);
          return made(chosen, [], detail);
        }
        return { changed: 'yes', id: null, name, revision: ours, told: [{ of: 'noId' }, ...signingInAgain('failed' in look ? look.signedOut : null)], detail };
      }
      if (!('file' in look)) return made(answered, [{ of: 'notLookedAt' }, ...signingInAgain('failed' in look ? look.signedOut : null)], `${detail}; then ${'failed' in look ? look.failed : 'Drive says the file is not there'}`);
      checkMade(look.file);
      return made(answered, look.file.md5Checksum === ours ? [] : [{ of: 'savedOver' }], detail);
    }
    // Lost: the file of the id asked for is it, if Drive made it so; if there is none, Drive may have made it under another.
    const look = await this.look(chosen, null, by);
    if ('gone' in look) return notKnown(`${sent.detail}; then there is no file of the id asked for`, null);
    if ('failed' in look) return notKnown(`${sent.detail}; then ${look.failed}`, look.signedOut);
    checkMade(look.file);
    // No other file can have the id: holding other than what was sent, it is a fault.
    if (look.file.md5Checksum !== ours) throw new Error(`Google Drive says the file made as ${name} holds other than what was sent: its MD5 is ${look.file.md5Checksum}.`);
    return made(chosen, [], sent.detail);
  }
}
