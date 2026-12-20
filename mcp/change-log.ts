/**
 * A log on disk of every change the server makes to the lessons it keeps:
 * when, to which lesson in which store, by which tool, and the steps. One line of JSON for
 * each, added to the end. It holds no lesson content beyond the steps.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { appendFile, open } from 'node:fs/promises';

/** One change, as it is logged. */
export interface Change {
  /** When the line was written, once the store had said what came of it, as an ISO 8601 time: not when Drive saved it, which the store does not know. */
  at: string;
  tool: string;
  /** Where the lesson is kept, as the store says: a folder on this Mac, or one in Google Drive. */
  store: string;
  /** The id of the lesson changed or made: in Google Drive, its file's id; null for one made whose id is not known. */
  lesson: string | null;
  /** The name it is kept under. */
  name: string;
  steps: unknown[];
  /** Set only for a change that may or may not have been saved, as the store could not find out which. */
  saved?: 'not known';
}

export class ChangeLog {
  private readonly path: string;

  private constructor(path: string) {
    this.path = path;
  }

  /** Opens the log, making it if it is not there, so that a log that cannot be written is found when the server starts and not at its first change. */
  static async open(path: string): Promise<ChangeLog> {
    // Only whoever runs the server can read it: the steps hold the words that went into lessons.
    const file = await open(path, 'a', 0o600);
    await file.close();
    return new ChangeLog(path);
  }

  async record(change: Omit<Change, 'at'>): Promise<void> {
    const entry: Change = { at: new Date().toISOString(), ...change };
    await appendFile(this.path, `${JSON.stringify(entry)}\n`);
  }
}
