/**
 * The lines the server logs of requests it turns away at the door, before
 * they are anyone's, kept to so many a minute. Anyone who can reach a door
 * can send as many as they like, and the log is kept to a size: so past the
 * most in a minute they are counted, and how many said at its end, and the
 * faults and changes worth keeping are not pushed out of it.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */

export interface RefusalLogOptions {
  /** The most lines written in a minute. */
  most: number;
  seconds: number;
  /** The time now, in milliseconds, and a way to run something later that can be called off: the clock's, but for a test. */
  now?: () => number;
  schedule?: (run: () => void, ms: number) => () => void;
}

export class RefusalLog {
  private readonly log: (line: string) => void;
  private readonly most: number;
  private readonly ms: number;
  private readonly now: () => number;
  private readonly schedule: (run: () => void, ms: number) => () => void;
  /** When this minute ends, how many have been written in it, and how many not. */
  private ends = -Infinity;
  private written = 0;
  private counted = 0;
  private callOff: (() => void) | null = null;

  constructor(log: (line: string) => void, options: RefusalLogOptions) {
    this.log = log;
    this.most = options.most;
    this.ms = options.seconds * 1000;
    this.now = options.now ?? Date.now;
    this.schedule =
      options.schedule ??
      ((run, ms) => {
        // It is not to keep the server running.
        const timer = setTimeout(run, ms).unref();
        return () => clearTimeout(timer);
      });
  }

  write(line: string): void {
    const now = this.now();
    if (now >= this.ends) {
      this.sayCounted();
      this.ends = now + this.ms;
      this.written = 0;
    }
    if (this.written < this.most) {
      this.written += 1;
      this.log(line);
      return;
    }
    this.counted += 1;
    this.callOff ??= this.schedule(() => {
      this.callOff = null;
      this.sayCounted();
    }, this.ends - now);
  }

  /** Says how many were not written, as the server stops. */
  close(): void {
    this.sayCounted();
  }

  private sayCounted(): void {
    this.callOff?.();
    this.callOff = null;
    if (this.counted === 0) return;
    this.log(`${this.counted} more ${this.counted === 1 ? 'request was' : 'requests were'} turned away in that minute, and not logged one by one.`);
    this.counted = 0;
  }
}
