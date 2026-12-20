/**
 * The server's log on disk, for when it is run as a service and nobody reads
 * its output as it comes: what it says and its faults, a line each, kept to
 * a size. Once the next line would take the file past it, the file is moved
 * to the same name with `.1` after it, in place of the one there, and
 * another begun: so the two together hold the latest lines and never more
 * than twice the size. Written as each line comes, so that what was logged
 * before the server ended, however it ended, is there.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { closeSync, fstatSync, openSync, renameSync, writeSync } from 'node:fs';

const CUT = ' [cut]';

export class LogFile {
  private readonly path: string;
  private readonly most: number;
  private file: number;
  private size: number;

  private constructor(path: string, most: number) {
    this.path = path;
    this.most = most;
    this.file = LogFile.opened(path);
    this.size = fstatSync(this.file).size;
  }

  /** Opens the log, making it if it is not there, so that one that cannot be written is found when the server starts. */
  static open(path: string, most: number): LogFile {
    return new LogFile(path, most);
  }

  // Only whoever runs the server can read it: a fault can hold the words of a lesson.
  private static opened(path: string): number {
    return openSync(path, 'a', 0o600);
  }

  write(line: string): void {
    // No one line may take more than half of it, so that the latest lines are always in the two files.
    const room = Math.floor(this.most / 2);
    let text = `${line}\n`;
    if (Buffer.byteLength(text) > room) {
      // Cut by its bytes, less a letter that the cut went through the middle of.
      const kept = Buffer.from(line).subarray(0, room - CUT.length - 1).toString('utf8').replace(/\uFFFD$/, '');
      text = `${kept}${CUT}\n`;
    }
    const bytes = Buffer.byteLength(text);
    if (this.size + bytes > this.most) {
      closeSync(this.file);
      renameSync(this.path, `${this.path}.1`);
      this.file = LogFile.opened(this.path);
      this.size = 0;
    }
    writeSync(this.file, text);
    this.size += bytes;
  }
}
