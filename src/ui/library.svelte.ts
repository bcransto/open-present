import { writeLessonFile } from '../format';
import { itemFileName, itemNameOf } from '../model';
import { DiskError, askForFolder, chooseFolder, folderAccess } from '../storage/disk';
import { keepLibraryFolder, keptLibraryFolder } from '../storage/kept-folder';
import { LibraryError, listLibrary, removeFromLibrary, renameInLibrary, saveToLibrary } from '../storage/library';
import type { LibraryEntry } from '../storage/library';
import type { Session } from './session.svelte';
import { NOT_OF_KEEPING } from '../saving/rule';

/**
 * How the library stands, which is what its panel shows. There is always
 * one of these to show: the panel is never just empty.
 */
type LibraryState =
  /** Not looked at yet. */
  | { is: 'looking' }
  /** No folder has been chosen for it on this Mac. */
  | { is: 'unchosen' }
  /** A folder was chosen, and Chrome has to be allowed to use it again, as after it is restarted. */
  | { is: 'unallowed'; folder: string }
  /** The folder is there to use, and this is what it holds. */
  | { is: 'open'; folder: string; entries: readonly LibraryEntry[] }
  /** The folder cannot be read: it has been moved or deleted. `why` is fit to show. */
  | { is: 'unreadable'; folder: string; why: string };

/**
 * The library in the window: the folder its items are kept in, what is in
 * it, and what the Library panel does with it. Each action tells the
 * teacher, in a notice, when it could not do what was asked.
 *
 * The folder belongs to this Mac and to no lesson, and every window uses the
 * same one. Nothing tells a window when the folder changes, in Finder or in
 * another window, so the panel looks again at moments of its own choosing:
 * see `refresh`.
 */
export class Library {
  readonly #session: Session;
  #state = $state.raw<LibraryState>({ is: 'looking' });
  /** The folder in use, once one has been found or chosen. */
  #folder: FileSystemDirectoryHandle | null = null;
  /** Counts the looks at the folder, so that one that finishes late does not put back what a later one found. */
  #looks = 0;

  constructor(session: Session) {
    this.#session = session;
  }

  get state(): LibraryState {
    return this.#state;
  }

  /**
   * Looks at the folder again: which one it is, whether it may be used, and
   * what it holds. A file that has not changed is not read again, so its
   * item stays the very one it was.
   */
  async refresh(): Promise<void> {
    const look = ++this.#looks;
    // Another window may have chosen a folder since. Without the browser's storage it is the one chosen here.
    const folder = (await keptLibraryFolder()) ?? this.#folder;
    const state = folder ? await this.#look(folder) : ({ is: 'unchosen' } as const);
    if (look !== this.#looks) return;
    this.#folder = folder;
    this.#state = state;
  }

  async #look(folder: FileSystemDirectoryHandle): Promise<LibraryState> {
    try {
      if ((await folderAccess(folder)) !== 'granted') return { is: 'unallowed', folder: folder.name };
      // What was found before is only of use for the same folder.
      const sameFolder = this.#state.is === 'open' && this.#folder !== null && (await folder.isSameEntry(this.#folder));
      const before = sameFolder && this.#state.is === 'open' ? this.#state.entries : [];
      return { is: 'open', folder: folder.name, entries: await listLibrary(folder, before) };
    } catch (error) {
      if (!(error instanceof LibraryError)) console.error(error);
      const why = error instanceof LibraryError ? error.message : `The folder “${folder.name}” could not be read.`;
      return { is: 'unreadable', folder: folder.name, why };
    }
  }

  /** Shows the window for choosing the library's folder, and uses the one chosen from then on. Call it from a click. */
  async choose(): Promise<void> {
    try {
      const folder = await chooseFolder();
      if (!folder) return;
      await keepLibraryFolder(folder);
      this.#folder = folder;
      await this.refresh();
    } catch (error) {
      this.#report(error, 'A folder could not be chosen.');
    }
  }

  /** Asks the teacher to let Chrome use the folder again. Call it from a click: Chrome asks only then. */
  async allow(): Promise<void> {
    const folder = this.#folder;
    if (!folder) return;
    try {
      if ((await askForFolder(folder)) !== 'granted') {
        this.#session.showNotice(`OpenPresent was not allowed to use the folder “${folder.name}”.`, NOT_OF_KEEPING);
      }
      await this.refresh();
    } catch (error) {
      this.#report(error, `OpenPresent could not ask to use the folder “${folder.name}”.`);
    }
  }

  /**
   * Saves what is selected on the page as an item of this name. An item of
   * that name is never written over without asking first.
   *
   * @returns true if it was saved
   */
  async saveSelection(name: string): Promise<boolean> {
    const session = this.#session;
    const folder = this.#folder;
    if (this.#state.is !== 'open' || !folder) return false;
    const fileName = itemFileName(name);
    if (fileName === null) {
      session.showNotice('Give the item a name.', NOT_OF_KEEPING);
      return false;
    }
    /** The item as a lesson file, with the name its file has as its title. */
    const bytesFor = (inFile: string): Uint8Array | null => {
      const item = session.selectionAsItem(itemNameOf(inFile));
      return item && writeLessonFile(item);
    };
    try {
      const bytes = bytesFor(fileName);
      if (!bytes) {
        session.showNotice('Nothing that is selected can be saved to the library.', NOT_OF_KEEPING);
        return false;
      }
      const first = await saveToLibrary(folder, name, bytes);
      if (!first.ok) {
        // The only reason left is that the name is taken.
        if (first.why !== 'taken') return false;
        const existing = itemNameOf(first.fileName);
        if (!window.confirm(`“${existing}” is already in the library.\n\nReplace it?`)) return false;
        // It keeps the file it had, and so that file's name.
        await saveToLibrary(folder, name, bytesFor(first.fileName) ?? bytes, 'replace');
      }
      await this.refresh();
      return true;
    } catch (error) {
      this.#report(error, 'The item could not be saved to the library.');
      await this.refresh();
      return false;
    }
  }

  /**
   * Puts an item on the page in view.
   *
   * @param at where the top-left corner of it goes, in points, when it is dropped on the page. With `null` it lands where a paste would.
   */
  place(entry: LibraryEntry, at: readonly [x: number, y: number] | null): void {
    if (entry.read.ok) this.#session.placeItem(entry.read.item, at);
  }

  /** Removes an item from the library, after asking: its file is deleted. */
  async remove(entry: LibraryEntry): Promise<void> {
    const folder = this.#folder;
    if (!folder) return;
    const question = `Remove “${entry.name}” from the library?\n\nIts file, ${entry.fileName}, will be deleted from the folder “${folder.name}”. It does not go to the Trash.`;
    if (!window.confirm(question)) return;
    try {
      await removeFromLibrary(folder, entry.fileName);
    } catch (error) {
      this.#report(error, `“${entry.name}” could not be removed from the library.`);
    }
    await this.refresh();
  }

  /**
   * Gives an item another name, which renames its file.
   *
   * @returns true if it now has the name asked for
   */
  async rename(entry: LibraryEntry, name: string): Promise<boolean> {
    const folder = this.#folder;
    if (!folder) return false;
    let renamed = false;
    try {
      const result = await renameInLibrary(folder, entry.fileName, name);
      renamed = result.ok;
      if (!result.ok) {
        this.#session.showNotice(
          result.why === 'no-name'
            ? 'Give the item a name.'
            : result.why === 'taken'
              ? `There is already an item called “${itemNameOf(result.fileName)}” in the library.`
              : 'To change only the capitals in an item’s name, rename its file in Finder.',
          NOT_OF_KEEPING,
        );
      }
    } catch (error) {
      this.#report(error, `“${entry.name}” could not be renamed.`);
    }
    await this.refresh();
    return renamed;
  }

  /** Shows an error's own message if it is one written for the teacher, else a plain one. */
  #report(error: unknown, fallback: string): void {
    const known = error instanceof LibraryError || error instanceof DiskError;
    if (!known) console.error(error);
    this.#session.showNotice(known ? error.message : fallback, NOT_OF_KEEPING);
  }
}
