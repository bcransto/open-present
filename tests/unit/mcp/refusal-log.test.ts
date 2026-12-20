import { beforeEach, describe, expect, it } from 'vitest';
import { RefusalLog } from '../../../mcp/refusal-log.ts';

/** The log of requests turned away, kept to so many lines a minute, so that a flood of them cannot push the rest of the log out. */

let lines: string[];
let now: number;
let due: Array<{ at: number; run: () => void }>;
const log = (): RefusalLog =>
  new RefusalLog((line) => lines.push(line), {
    most: 3,
    seconds: 60,
    now: () => now,
    schedule: (run, ms) => {
      const entry = { at: now + ms, run };
      due.push(entry);
      return () => (due = due.filter((each) => each !== entry));
    },
  });
/** Moves the clock on, running what fell due. */
const pass = (ms: number): void => {
  now += ms;
  for (const entry of due.filter((each) => each.at <= now)) {
    due = due.filter((each) => each !== entry);
    entry.run();
  }
};

beforeEach(() => {
  lines = [];
  now = 0;
  due = [];
});

describe('the log of refusals', () => {
  it('writes each, up to the most in a minute', () => {
    const refusals = log();
    for (const n of [1, 2, 3]) refusals.write(`refused ${n}`);
    expect(lines).toEqual(['refused 1', 'refused 2', 'refused 3']);
    expect(due).toEqual([]);
  });

  it('counts those past the most, and says how many at the end of the minute', () => {
    const refusals = log();
    for (let n = 1; n <= 10; n += 1) refusals.write(`refused ${n}`);
    expect(lines.length).toBe(3);
    pass(60_000);
    expect(lines.at(-1)).toBe('7 more requests were turned away in that minute, and not logged one by one.');
    // A new minute begins with the next.
    refusals.write('refused again');
    expect(lines.at(-1)).toBe('refused again');
  });

  it('says how many it has not written when it is closed', () => {
    const refusals = log();
    for (let n = 1; n <= 5; n += 1) refusals.write(`refused ${n}`);
    refusals.close();
    expect(lines.at(-1)).toBe('2 more requests were turned away in that minute, and not logged one by one.');
    expect(due).toEqual([]);
    pass(60_000);
    expect(lines.length).toBe(4);
  });
});
