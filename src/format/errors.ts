import type { Issue } from './validate';

export type FormatErrorCode =
  /** Not a zip, no lesson.json inside, or not an OpenPresent document. */
  | 'not-a-lesson'
  /** An OpenPresent lesson that breaks the format's rules. */
  | 'invalid'
  /** Saved by a newer build, in a shape this build cannot read. */
  | 'too-new'
  /** An old version with no migration path to the current one. */
  | 'unsupported-version';

/** Thrown when a lesson cannot be opened or saved. `message` is fit to show a teacher. */
export class LessonFormatError extends Error {
  readonly code: FormatErrorCode;
  readonly issues: readonly Issue[];

  constructor(code: FormatErrorCode, message: string, issues: readonly Issue[] = []) {
    super(message);
    this.name = 'LessonFormatError';
    this.code = code;
    this.issues = issues;
  }
}
