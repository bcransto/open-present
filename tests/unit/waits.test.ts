import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A test waits for the thing it needs and not for a time (README, Tests). Where one does wait a fixed time,
 * the line above it says which kind of wait it is and why, in these words: `// Fixed wait (kind): why.` This
 * test finds every fixed wait in the tests and fails on one that does not say, so that the record of them is
 * where they are and cannot fall behind them.
 *
 * A wait of no time at all, which only lets what is already due take its turn, is not a wait for a time and
 * is not marked. Nor is a time limit (`test.setTimeout`).
 */

/** The kinds there are, and what each can cost. A wait that is of none of them should be a wait for the thing itself. */
const KINDS: Record<string, string> = {
  nothing: 'Waits for nothing to happen, which has no moment of its own to wait for. What it guards against could come later than the wait and be passed over.',
  guess: 'Waits for a thing the test has no way to see, and guesses how long it takes. On a very busy machine the thing can take longer: the test then fails with nothing at fault, or, where the line says so, passes without having tried what it is for.',
  'app clock': 'Sits through a clock of the app’s own in real time, where the test needs the app to have got past it.',
  'stand-in': 'The slowness of a stand-in that is slow on purpose. The test waits on what follows from it, not on this.',
  'moved clock': 'Under a clock that the test itself moves on, so no time is sat through.',
  pace: 'Moves as a hand does, a frame at a time.',
  'time itself': 'Time passing is what the test needs: it measures over it, or needs a later time than before.',
};

const top = resolve(__dirname, '../..');
const under = (folder: string): string[] =>
  readdirSync(join(top, folder), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? under(join(folder, each.name)) : each.name.endsWith('.ts') ? [relative(top, join(top, folder, each.name))] : []));

/** Whether a line waits a fixed time: Playwright's wait, or a timer that is given a time other than none. */
function waits(line: string): boolean {
  if (/^\s*(\/\/|\*)/.test(line)) return false;
  if (line.includes('waitForTimeout(')) return true;
  const timer = /(?<![.\w])setTimeout\((.*)$/.exec(line);
  if (!timer) return false;
  // What the timer is given after the thing to do: nothing, or `0`, is no time.
  const time = /,\s*([^,()]+)\)[);,\s]*$/.exec(timer[1]!)?.[1]?.trim();
  return time !== undefined && time !== '0';
}

const MARK = /^\s*\/\/ Fixed wait \(([a-z -]+)\): \S.*\.$/;

describe('a fixed wait in the tests', () => {
  const files = under('tests').filter((file) => file !== 'tests/unit/waits.test.ts');
  const found = files.flatMap((file) => {
    const lines = readFileSync(join(top, file), 'utf8').split('\n');
    return lines.flatMap((line, n) => (waits(line) ? [{ where: `${file}:${n + 1}`, line: line.trim(), mark: MARK.exec(lines[n - 1] ?? '')?.[1] ?? null }] : []));
  });

  it('is told from what is no wait for a time', () => {
    for (const line of ['await page.waitForTimeout(300);', 'await new Promise((done) => setTimeout(done, 300));', 'if (slowly) await new Promise((soon) => setTimeout(soon, after));', 'setTimeout(() => resolve(count), 400);', 'setTimeout(() => response.socket?.destroy(), 20);']) {
      expect(waits(line), line).toBe(true);
    }
    for (const line of ['await new Promise((resolve) => setTimeout(resolve));', 'await new Promise((soon) => setTimeout(soon, 0));', 'test.setTimeout(90_000);', 'info.setTimeout(info.timeout + A_START);', '// await page.waitForTimeout(300);', 'setTimeout(() => other.hold(), 0);']) {
      expect(waits(line), line).toBe(false);
    }
  });

  it('says on the line above it which kind of wait it is, and why', () => {
    expect(found.length).toBeGreaterThan(50);
    expect(found.filter(({ mark }) => mark === null || !(mark in KINDS)).map(({ where, line }) => `${where}: ${line}`)).toEqual([]);
  });

  it('is of every kind there is said to be, so that no kind is kept that nothing is', () => {
    expect([...new Set(found.map(({ mark }) => mark))].sort()).toEqual(Object.keys(KINDS).sort());
  });

  it('has no mark where there is no wait', () => {
    const marks = files.flatMap((file) => {
      const lines = readFileSync(join(top, file), 'utf8').split('\n');
      return lines.flatMap((line, n) => (MARK.test(line) && !waits(lines[n + 1] ?? '') ? [`${file}:${n + 1}`] : []));
    });
    expect(marks).toEqual([]);
  });
});
