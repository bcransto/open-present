import type { AssetMap, Lesson, LessonFile, Page } from '../format';
import { CommandError } from './command';
import type { Command } from './command';
import { History } from './history';
import type { SavePoint } from './history';
import { allIds, groupIds, pageIdsNamed } from './lookup';

/** `p` for pages, `o` for objects, `k` for class ink strokes, `g` for groups. */
export type IdPrefix = 'p' | 'o' | 'k' | 'g';

export interface DocumentOptions {
  /** A lesson saved by a newer build: it can be shown but not changed. */
  readOnly?: boolean;
  /**
   * The lesson already differs from what is on disk, or is not on disk at all:
   * one just made from a PDF, or one restored with changes that were never saved.
   */
  unsaved?: boolean;
}

/**
 * An open lesson: its data, its assets and its undo history.
 *
 * Read `lesson` freely, but change it only through `execute`, so every change
 * can be undone and every listener hears about it.
 */
export class LessonDocument {
  readonly lesson: Lesson;
  readonly assets: AssetMap;
  readonly readOnly: boolean;

  #history = new History();
  #listeners = new Set<() => void>();
  #lastIssued = new Map<IdPrefix, number>();
  /** The highest number found in use for each prefix, in the list of pages it was looked for in: see `newId`. */
  #highestFound = new Map<IdPrefix, { pages: readonly Page[]; highest: number }>();

  constructor(file: LessonFile, options: DocumentOptions = {}) {
    this.lesson = file.lesson;
    this.assets = file.assets;
    this.readOnly = options.readOnly ?? false;
    if (options.unsaved) this.#history.markUnsaved();
    // A page's id is held outside the lesson too: by a jump in something copied, which may be pasted
    // after the page has gone. So no new page ever takes the id of a page this lesson had when it was
    // opened, deleted since or not, nor one that a jump in it names though no page has it, as a copy
    // of the app from before jumps leaves one. With `newId` never giving an id twice, a jump that
    // has lost its page stays lost.
    this.#lastIssued.set('p', highestNumbered('p', pageIdsNamed(this.lesson)));
  }

  /**
   * Sets the lesson's title to match the name of the file it is saved as. This
   * belongs to saving, not to editing, so it is not a step that can be undone.
   */
  retitle(title: string): void {
    if (this.readOnly || this.lesson.title === title) return;
    this.lesson.title = title;
    this.#notify();
  }

  /**
   * Takes files into the lesson's own, each under the path given: those that
   * come with objects pasted from another lesson. A file the lesson already
   * holds under that path is left as it is. A read-only lesson takes none.
   *
   * This is no step to undo. A file that nothing in the lesson names is not
   * written when the lesson is saved, so one whose paste is undone is not kept.
   */
  takeAssets(files: AssetMap): void {
    if (this.readOnly) return;
    for (const [path, bytes] of files) if (!this.assets.has(path)) this.assets.set(path, bytes);
  }

  /** Runs a command. Throws a CommandError, with the lesson untouched, if it cannot be done. */
  execute(command: Command): void {
    if (this.readOnly) throw new CommandError('This lesson is open read-only.');
    this.#history.execute(command, this.lesson);
    this.#notify();
  }

  undo(): boolean {
    const changed = this.#history.undo(this.lesson);
    if (changed) this.#notify();
    return changed;
  }

  redo(): boolean {
    const changed = this.#history.redo(this.lesson);
    if (changed) this.#notify();
    return changed;
  }

  get canUndo(): boolean {
    return this.#history.canUndo;
  }

  get canRedo(): boolean {
    return this.#history.canRedo;
  }

  get undoLabel(): string | null {
    return this.#history.undoLabel;
  }

  get redoLabel(): string | null {
    return this.#history.redoLabel;
  }

  /** True when there are changes that have not been saved. */
  get isDirty(): boolean {
    return this.#history.isDirty;
  }

  /** Where the lesson stands among its changes now, for a save to say afterwards what it saved: see `markSaved`. */
  get savePoint(): SavePoint {
    return this.#history.point;
  }

  /**
   * Call after the lesson has been written to disk.
   *
   * @param at where the lesson stood when it was written, as `savePoint` gave it then. A lesson changed since is still not saved.
   */
  markSaved(at: SavePoint = this.savePoint): void {
    this.#history.markSaved(at);
    this.#notify();
  }

  /** Call when what the lesson was saved as is no longer what is kept of it: it then has changes that are not saved, whatever is undone, until it is next saved. */
  markUnsaved(): void {
    this.#history.markUnsaved();
    this.#notify();
  }

  /** Calls `listener` after every change. Returns a function that stops it. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  /**
   * A new id such as `o7`, not used anywhere in the lesson. An id is never
   * given out twice while the lesson is open, so undoing a delete cannot bring
   * back an object whose id has since gone to another.
   *
   * A group's id, such as `g2`, is one no group in the lesson has. It names
   * no object, so it is looked for among the groups and not among the ids of
   * pages and objects.
   *
   * The lesson is looked through for the highest number in use, and not
   * again until it has changed: every change gives it a new list of pages.
   * So the ids for all the parts a rub of the eraser leaves, which are asked
   * for one after another before anything changes, cost one look between them.
   */
  newId(prefix: IdPrefix): string {
    const pages = this.lesson.pages;
    let found = this.#highestFound.get(prefix);
    if (found?.pages !== pages) {
      found = { pages, highest: highestNumbered(prefix, prefix === 'g' ? groupIds(this.lesson) : allIds(this.lesson)) };
      this.#highestFound.set(prefix, found);
    }
    const next = Math.max(found.highest, this.#lastIssued.get(prefix) ?? 0) + 1;
    this.#lastIssued.set(prefix, next);
    return `${prefix}${next}`;
  }

  #notify(): void {
    for (const listener of [...this.#listeners]) listener();
  }
}

/** The highest number among the ids that are a prefix and a number, such as `o7`, or 0 if none is. */
function highestNumbered(prefix: IdPrefix, ids: Iterable<string>): number {
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  let highest = 0;
  for (const id of ids) {
    const match = pattern.exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}
