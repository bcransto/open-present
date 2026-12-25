import type { Lesson } from '../format';
import type { Command } from './command';

/** A command that has been run. A fresh one each time, so the same command run twice is two entries. */
interface Entry {
  command: Command;
}

/** Stands for a saved state that no amount of undoing reaches. It is never on a stack. */
const NEVER_SAVED: Entry = { command: { label: '', do() {}, undo() {} } };

/** A place among a lesson's changes, to be handed back to `markSaved`. It says nothing to whoever carries it. */
export type SavePoint = object | null;

/** The undo and redo stacks for one lesson. */
export class History {
  #done: Entry[] = [];
  #undone: Entry[] = [];
  /** The top of the done stack when the lesson was last saved. `null` means the stack was empty. */
  #saved: SavePoint = null;

  /** Runs a command and makes it the next thing to undo. If it throws, nothing is recorded. */
  execute(command: Command, lesson: Lesson): void {
    command.do(lesson);
    this.#done.push({ command });
    this.#undone = [];
  }

  /** Undoes the latest command. Returns false if there was nothing to undo. */
  undo(lesson: Lesson): boolean {
    const entry = this.#done.pop();
    if (!entry) return false;
    entry.command.undo(lesson);
    this.#undone.push(entry);
    return true;
  }

  /** Redoes the latest undone command. Returns false if there was nothing to redo. */
  redo(lesson: Lesson): boolean {
    const entry = this.#undone.pop();
    if (!entry) return false;
    entry.command.do(lesson);
    this.#done.push(entry);
    return true;
  }

  get canUndo(): boolean {
    return this.#done.length > 0;
  }

  get canRedo(): boolean {
    return this.#undone.length > 0;
  }

  /** The label of the command undo would reverse, or `null`. */
  get undoLabel(): string | null {
    return this.#done.at(-1)?.command.label ?? null;
  }

  /** The label of the command redo would run again, or `null`. */
  get redoLabel(): string | null {
    return this.#undone.at(-1)?.command.label ?? null;
  }

  /** True when the lesson differs from what was last saved. */
  get isDirty(): boolean {
    return (this.#done.at(-1) ?? null) !== this.#saved;
  }

  /**
   * Where the lesson stands among its changes now: what a save takes note of as it writes the lesson, to say
   * afterwards what it was that it saved.
   */
  get point(): SavePoint {
    return this.#done.at(-1) ?? null;
  }

  /**
   * Says the lesson was saved as it stood at a point, which is now unless said. A save takes a while, and the
   * lesson can be changed meanwhile: it is then still not as it was saved, and still says so.
   */
  markSaved(at: SavePoint = this.point): void {
    this.#saved = at;
  }

  /** Says the lesson has changes that are not saved, whatever is undone, until it is next saved. */
  markUnsaved(): void {
    this.#saved = NEVER_SAVED;
  }
}
