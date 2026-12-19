/**
 * The one engine the server keeps, and the queue its requests wait in.
 *
 * The engine is started once and used for every request, one at a time, as
 * its calls are meant to come. A request is given its turn whole, reading
 * and saving included, so that no two requests ever work on lessons at once.
 *
 * What goes wrong in the engine is met here. A fault the page threw, which
 * the caller did nothing to cause, is told as it is: the engine is as fit
 * after it. Any other fault may have left the engine unfit, as a Chrome
 * that has died leaves it: so the engine is closed, a new one started, and
 * what was being asked of it asked again, once. That is safe because the
 * engine changes nothing anywhere: what it gives back is only saved after.
 * A turn that runs past its time is ended, and its engine with it, as one
 * that hangs would hold up every request after it.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { PageFault, UsageError, pageMessage } from '../cli/engine.ts';
import type { Engine } from '../cli/engine.ts';

/** Asks something of the engine, on the turn it is given. */
export type AskEngine = <T>(use: (engine: Engine) => Promise<T>) => Promise<T>;

/** What is said of a request that comes once the server is stopping. */
export const STOPPING = 'The server is stopping, so this was not done. Ask again once it is running.';

/** A turn that ran past its time. It is told to the caller as a refusal, in plain words, and logged. */
export class TooLong extends UsageError {}

export class EngineKeeper {
  private engine: Promise<Engine> | null = null;
  /** Engines being closed, which closing the keeper waits for. */
  private readonly closing = new Set<Promise<void>>();
  /** The turn before the next, which it waits for. */
  private last: Promise<unknown> = Promise.resolve();

  /** How many turns have been given that have not begun. */
  private waiting = 0;
  /**
   * Set once the keeper is being closed, after which no turn is given. One given before still has its
   * turn, and is given an engine if it needs one: that is closed with the rest once the turns are over.
   */
  private closed = false;

  private readonly start: () => Promise<Engine>;
  private readonly seconds: number;
  private readonly most: number;
  private readonly log: (line: string) => void;

  /**
   * @param start starts an engine
   * @param bounds the longest a turn may take, in seconds, and the most turns that may wait for theirs at once
   * @param log says what went wrong, in a line, where the server's faults are logged
   */
  constructor(start: () => Promise<Engine>, bounds: { seconds: number; waiting: number }, log: (line: string) => void) {
    this.start = start;
    this.seconds = bounds.seconds;
    this.most = bounds.waiting;
    this.log = log;
  }

  /** Starts the engine now, so that the first request does not wait for it, and so that one that cannot start is known at once. */
  async ready(): Promise<void> {
    await this.current();
  }

  private current(): Promise<Engine> {
    if (!this.engine) {
      const starting = this.start();
      // One that did not start is not kept: the next request tries again.
      starting.catch(() => {
        if (this.engine === starting) this.engine = null;
      });
      this.engine = starting;
    }
    return this.engine;
  }

  /** Forgets an engine, so that the next request starts another, and closes it without waiting: closing one that hangs takes some seconds. */
  private discard(starting: Promise<Engine>): void {
    if (this.engine === starting) this.engine = null;
    // One that never started has nothing to close.
    const closed = starting.then(
      (engine) => engine.close().catch((error: unknown) => this.log(`An engine could not be closed: ${pageMessage(error)}`)),
      () => undefined,
    );
    this.closing.add(closed);
    void closed.finally(() => this.closing.delete(closed));
  }

  /**
   * Gives a request its turn, once every request before it has had its own,
   * and gives back what it came to. It is refused at once if as many wait
   * as may: each holds what it was sent while it waits, and a queue with no
   * end would hold without end. And it is not done if, when its turn comes,
   * whoever asked has gone, as nobody would hear what it came to.
   *
   * @param gone what says that whoever asked has gone
   */
  turn<T>(work: (ask: AskEngine) => Promise<T>, gone?: AbortSignal): Promise<T> {
    if (this.closed) return Promise.reject(new UsageError(STOPPING));
    if (this.waiting >= this.most) {
      return Promise.reject(new UsageError(`${this.waiting === 1 ? '1 request is' : `${this.waiting} requests are`} waiting already, which is as many as may wait at once: ask again in a while.`));
    }
    this.waiting += 1;
    const run = async (): Promise<T> => {
      this.waiting -= 1;
      if (gone?.aborted) throw new UsageError('Whoever asked for this had gone before its turn came, so it was not done.');
      const ends = Date.now() + this.seconds * 1000;
      const ask: AskEngine = (use) => this.ask(use, ends);
      return await work(ask);
    };
    const mine = this.last.then(run, run);
    this.last = mine.catch(() => undefined);
    return mine;
  }

  private async ask<T>(use: (engine: Engine) => Promise<T>, ends: number): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      const starting = this.current();
      try {
        return await this.inTime(
          starting.then((engine) => use(engine)),
          ends,
        );
      } catch (error) {
        if (error instanceof TooLong) {
          this.log(error.message);
          this.discard(starting);
          throw error;
        }
        if (error instanceof UsageError || error instanceof PageFault) throw error;
        this.discard(starting);
        if (attempt === 2) throw error;
        this.log(`The engine went wrong, and is being replaced to ask again: ${pageMessage(error)}`);
      }
    }
  }

  /** What a promise comes to, unless the turn's time runs out first. */
  private inTime<T>(promise: Promise<T>, ends: number): Promise<T> {
    // What comes too late is let go of quietly: the engine it came from is being closed.
    promise.catch(() => undefined);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, refused) => {
      timer = setTimeout(() => refused(new TooLong(`This took longer than ${this.seconds} seconds, so it was stopped.`)), Math.max(0, ends - Date.now()));
    });
    return Promise.race([promise, late]).finally(() => clearTimeout(timer));
  }

  /** Gives no more turns, waits for the requests already given one, then closes the engine. */
  async close(): Promise<void> {
    this.closed = true;
    await this.last;
    if (this.engine) this.discard(this.engine);
    await Promise.all(this.closing);
  }
}
