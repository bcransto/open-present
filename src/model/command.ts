import type { Lesson } from '../format';

/**
 * One change to a lesson that can be undone. Every edit goes through one.
 *
 * `do` either makes the whole change or throws a CommandError and leaves the
 * lesson as it was. `undo` is only called after a successful `do`, and `do` may
 * be called again after `undo` (that is redo).
 */
export interface Command {
  /** Names the change in the Edit menu, as in "Undo Add Text". */
  readonly label: string;
  do(lesson: Lesson): void;
  undo(lesson: Lesson): void;
}

/** A command was asked to do something the lesson does not allow. */
export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandError';
  }
}
