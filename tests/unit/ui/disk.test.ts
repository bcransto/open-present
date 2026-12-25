import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeFile } from '../../../src/storage/disk';
import type { FileOnThisMac } from '../../../src/storage/disk';

/**
 * Writing a file on this Mac (`src/storage/disk.ts`), for what cannot be seen in the app without a disk that
 * does not answer: when a write is said to be taking long.
 */

/** How long a write may take before it is said to be taking long: ten seconds. */
const SLOW_AFTER = 10_000;

/** A file whose write ends when the test says, and which Chrome asks about first if it is said to. */
function slowFile(asks = false) {
  const made = {
    ends: (): void => {},
    allows: (_answer: 'granted' | 'denied'): void => {},
    handle: {
      name: 'Cells.op',
      queryPermission: async () => (asks ? 'prompt' : 'granted'),
      requestPermission: () => new Promise<string>((answer) => (made.allows = answer)),
      createWritable: async () => ({ write: async () => {}, close: () => new Promise<void>((ends) => (made.ends = ends)), abort: async () => {} }),
    } as unknown as FileOnThisMac,
  };
  return made;
}

const turn = async (): Promise<void> => {
  for (let each = 0; each < 20; each++) await Promise.resolve();
};

describe('a write to a file on this Mac', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('that has not ended after ten seconds is said to be taking long, once, with what the teacher can do meanwhile, and still ends when the disk answers', async () => {
    const file = slowFile();
    const said: string[][] = [];
    const written = writeFile(file.handle, new Uint8Array(), (...words) => void said.push(words));
    await vi.advanceTimersByTimeAsync(SLOW_AFTER - 1);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(said).toEqual([['“Cells.op” is taking a long time to save.', 'Save As saves the lesson somewhere else meanwhile.']]);
    await vi.advanceTimersByTimeAsync(10 * SLOW_AFTER);
    expect(said).toHaveLength(1);
    file.ends();
    await expect(written).resolves.toBeUndefined();
  });

  it('that ends sooner is never said to be taking long', async () => {
    const file = slowFile();
    const said: string[][] = [];
    const written = writeFile(file.handle, new Uint8Array(), (...words) => void said.push(words));
    await turn();
    file.ends();
    await written;
    await vi.advanceTimersByTimeAsync(2 * SLOW_AFTER);
    expect(said).toEqual([]);
  });

  it('is not said to be taking long while Chrome’s question about changing the file is open: the time is counted from the answer', async () => {
    const file = slowFile(true);
    const said: string[][] = [];
    const written = writeFile(file.handle, new Uint8Array(), (...words) => void said.push(words));
    await vi.advanceTimersByTimeAsync(3 * SLOW_AFTER);
    expect(said).toEqual([]);
    file.allows('granted');
    await vi.advanceTimersByTimeAsync(SLOW_AFTER - 1);
    expect(said).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(said).toHaveLength(1);
    file.ends();
    await written;
  });
});
