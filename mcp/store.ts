/**
 * Where the server's lessons come from and go to. The server knows a lesson
 * only by an id the store gave out, and asks the store for its bytes and
 * gives it bytes back: it never sees where a lesson is kept. So a store of
 * another kind, such as one in Google Drive, can take the place of the folder
 * here and nothing else need change.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, open, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { UsageError } from '../cli/engine.ts';
import { LESSON_EXTENSION, forFileName, isLessonFileName } from '../src/model/file-name.ts';

/** A lesson in the store, as it is listed. */
export interface StoredLesson {
  /** The id the store knows it by. It means nothing outside the store. */
  id: string;
  /** The name of its file, such as `Energy Transfer.op`, which the app titles it by when it is saved. */
  name: string;
}

/** A lesson as it was saved or read: which version of it that was. */
export interface SavedLesson extends StoredLesson {
  /** Which version of the lesson this is: it changes whenever the lesson does. */
  revision: string;
}

/** A lesson as it was read. */
export interface ReadLesson extends SavedLesson {
  bytes: Uint8Array;
}

/** What came of saving a lesson. */
export interface Saved {
  /** The revision the lesson now is. */
  revision: string;
  /**
   * What the caller is to be told of the saving beside that it was done, in
   * plain words, when the store knows something they would want to: that
   * another save came at the same moment, say. Left out when there is nothing.
   */
  note?: string;
}

/** A lesson as it was made. */
export type MadeLesson = SavedLesson & Pick<Saved, 'note'>;

/**
 * The lessons, kept somewhere. What it is asked that it cannot do because of
 * what was asked, such as a lesson that is not there or a name that is taken,
 * it throws as a `UsageError` in plain words. Anything else it throws is a
 * fault.
 */
export interface LessonStore {
  /** Where it keeps the lessons, in words, as the change log names it: such as `the folder /Users/someone/Lessons`. */
  readonly where: string;
  list(): Promise<StoredLesson[]>;
  read(id: string): Promise<ReadLesson>;
  /**
   * Puts new bytes in the place of a lesson, unless it is no longer the
   * revision given, in which case it is left as it is and that is refused
   * (see notThatRevision): whatever changed it would be lost.
   */
  replace(id: string, bytes: Uint8Array, revision: string): Promise<Saved>;
  /** Keeps a new lesson under a name. A lesson that has the name already is never written over: that is refused. */
  create(name: string, bytes: Uint8Array): Promise<MadeLesson>;
}

/**
 * A refusal of something the caller did not get wrong and cannot put right,
 * such as a store that cannot be reached, but can act on: by asking again in
 * a while, say. It is told in plain words, and what is known of it, which
 * the caller is not to be told, is logged as a fault is.
 */
export class Unavailable extends UsageError {
  readonly detail: string;
  constructor(message: string, detail: string) {
    super(message);
    this.detail = detail;
  }
}

/**
 * What is said of a change refused because the lesson is not the revision it was to be made to. Which
 * revisions a lesson has had is not kept, so a revision it had once cannot be told from one made up.
 */
export const notThatRevision = (name: string, revision: string): UsageError =>
  new UsageError(
    `${name} is not that revision, so nothing was saved. Either it has changed since that revision was read, and saving would lose what changed it, or ${JSON.stringify(revision)} is not a revision it has had. Describe it again, and work from what it holds now and the revision it gives.`,
  );

/** A revision is what the bytes are, which is short enough to be given back as it is and long enough that no two versions share one. */
const revisionOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
/** A file's id: the same for as long as the file has its name, and no way to say a path. */
const idOf = (fileName: string): string => createHash('sha256').update(fileName).digest('hex').slice(0, 16);

export const notThere = (id: string): UsageError => new UsageError(`There is no lesson "${id}". list_lessons gives the lessons there are, with their ids.`);

export const nameTaken = (name: string): UsageError => new UsageError(`There is a lesson called ${name} already. It has not been changed: give the new one another name.`);

/** Whether a file of this name is listed as a lesson: its name ends in `.op`, and it is not hidden. */
export const isListedName = (name: string): boolean => isLessonFileName(name) && !name.startsWith('.');

/**
 * Refuses a name a new lesson cannot be given. The name is the file's, and
 * nothing else: it is never a path, and a name that a file could not have
 * as it is, which the app would change before it saved, is refused rather
 * than changed. What is before the ending is what the app makes a name of,
 * as it makes one of a title.
 */
export function checkNewName(name: string): void {
  if (!isLessonFileName(name)) throw new UsageError(`A lesson is kept in a file whose name ends in ${LESSON_EXTENSION}. "${name}" does not.`);
  const before = name.slice(0, -LESSON_EXTENSION.length);
  if (before === '' || forFileName(before) !== before) {
    throw new UsageError(
      `"${name}" cannot be a lesson's name. A name cannot have / \\ : * ? " < > | in it, nor a control character, a line or paragraph separator, or a character that cannot be seen or that turns the text around, such as a zero-width space or a right-to-left override. Nor can it have a space at its start or just before ${LESSON_EXTENSION}, or a dot at its start, and it must have something before ${LESSON_EXTENSION}.`,
    );
  }
  // As long as a Mac's disk takes, so that a lesson kept anywhere can be saved to one.
  if (Buffer.byteLength(name) > 255) throw new UsageError(`"${name}" is too long to be the name of a file.`);
}

/**
 * A folder on this Mac, given when the server starts, and its lesson files.
 *
 * Nothing it is asked can reach outside the folder. An id is looked for
 * among the files the folder holds, and never made into a path. A lesson is a
 * plain file directly in the folder whose name ends in `.op` and does not
 * start with a dot: a folder in it, a link to somewhere else and a hidden
 * file are none. A file is opened so that a link put in its place is not
 * followed, and is written beside where it goes and then moved into place,
 * which replaces a link rather than writing through it.
 */
/** A new name for a file being written beside a lesson, hidden and never one a lesson has; and what every such name is. */
const savingName = (): string => `.${randomUUID()}.saving`;
const SAVING = /^\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.saving$/;

export class FolderStore implements LessonStore {
  private readonly folder: string;
  readonly where: string;

  private constructor(folder: string) {
    this.folder = folder;
    this.where = `the folder ${folder}`;
  }

  /** Opens the store on a folder, which must be there. */
  static async open(folder: string): Promise<FolderStore> {
    const real = await realpath(folder).catch(() => {
      throw new Error(`There is no folder of lessons at ${folder}.`);
    });
    if (!(await stat(real)).isDirectory()) throw new Error(`${folder} is not a folder.`);
    // A save cut short, by the server being ended in the middle of one, leaves what it was writing beside
    // the lesson. Only a plain file of the name a save gives is one: nothing else is taken away.
    for (const entry of await readdir(real, { withFileTypes: true })) {
      if (entry.isFile() && SAVING.test(entry.name)) await rm(join(real, entry.name), { force: true });
    }
    return new FolderStore(real);
  }

  async list(): Promise<StoredLesson[]> {
    const entries = await readdir(this.folder, { withFileTypes: true });
    // An entry read this way says what it is itself, and not what a link leads to.
    return entries
      .filter((entry) => entry.isFile() && isListedName(entry.name))
      .map((entry) => ({ id: idOf(entry.name), name: entry.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The lesson of an id, as it is listed now. */
  private async find(id: string): Promise<StoredLesson> {
    const found = (await this.list()).find((lesson) => lesson.id === id);
    if (!found) throw notThere(id);
    return found;
  }

  /** The bytes of a file in the folder, read so that a link in its place is not followed. */
  private async bytesOf(name: string): Promise<Uint8Array | null> {
    const file = await open(join(this.folder, name), constants.O_RDONLY | constants.O_NOFOLLOW).catch((error: NodeJS.ErrnoException) => {
      // Gone, or a link put in its place since the folder was listed.
      if (error.code === 'ENOENT' || error.code === 'ELOOP') return null;
      throw error;
    });
    if (!file) return null;
    try {
      if (!(await file.stat()).isFile()) return null;
      return new Uint8Array(await file.readFile());
    } finally {
      await file.close();
    }
  }

  async read(id: string): Promise<ReadLesson> {
    const lesson = await this.find(id);
    const bytes = await this.bytesOf(lesson.name);
    if (!bytes) throw notThere(id);
    return { ...lesson, bytes, revision: revisionOf(bytes) };
  }

  /** Writes bytes to a new hidden file in the folder, and gives back its name. */
  private async written(bytes: Uint8Array): Promise<string> {
    const name = savingName();
    const file = await open(join(this.folder, name), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o644);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } catch (error) {
      await file.close();
      await rm(join(this.folder, name), { force: true });
      throw error;
    }
    await file.close();
    return name;
  }

  async replace(id: string, bytes: Uint8Array, revision: string): Promise<Saved> {
    const lesson = await this.find(id);
    const now = await this.bytesOf(lesson.name);
    if (!now) throw notThere(id);
    // Something else can still change the file in the moment between this look and the move below. A
    // folder gives no way to close that gap: Drive, which will take the folder's place, does.
    if (revisionOf(now) !== revision) throw notThatRevision(lesson.name, revision);
    const beside = await this.written(bytes);
    try {
      await rename(join(this.folder, beside), join(this.folder, lesson.name));
    } catch (error) {
      await rm(join(this.folder, beside), { force: true });
      throw error;
    }
    return { revision: revisionOf(bytes) };
  }

  async create(name: string, bytes: Uint8Array): Promise<MadeLesson> {
    checkNewName(name);
    const beside = await this.written(bytes);
    try {
      // A link to a name that is taken fails, whatever has it and in whatever capitals a Mac's disk takes
      // for the same name. So nothing is ever written over, with no moment between a look and the write.
      await link(join(this.folder, beside), join(this.folder, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw nameTaken(name);
      throw error;
    } finally {
      await rm(join(this.folder, beside), { force: true });
    }
    return { id: idOf(name), name, revision: revisionOf(bytes) };
  }
}
