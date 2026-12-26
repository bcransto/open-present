/**
 * Choosing a file or a folder in Google Drive, as the add-on's pieces ask for it. Google's own window
 * does it (`picker.ts`), and the unit tests give a choosing of their own.
 */

/** What was chosen. */
export interface Chosen {
  id: string;
  name: string;
}

export interface Choosing {
  /**
   * Asks the teacher to choose a lesson in Drive.
   *
   * @param token a token for the teacher's Drive, which must not have run out
   * @param only a file's ID, to show that file and no other: for a link to a lesson the app may not open until it is chosen
   * @returns what was chosen, or `null` if the window was closed without a choice
   * @throws PickerError if the window could not be shown
   */
  chooseLesson(token: string, only?: string): Promise<Chosen | null>;
  /** Asks the teacher to choose a folder in Drive, to save a lesson in. */
  chooseFolder(token: string, fileName: string): Promise<Chosen | null>;
}

/** The window could not be shown, for a reason worth telling the teacher. `message` is fit to show, and says what happened; `advice` says what they can do, if there is anything. */
export class PickerError extends Error {
  readonly advice: string;

  constructor(message: string, { advice = '', cause }: { advice?: string; cause?: unknown } = {}) {
    super(message, { cause });
    this.name = 'PickerError';
    this.advice = advice;
  }
}
