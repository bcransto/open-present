import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LogFile } from '../../../mcp/log-file.ts';

/** The server's own log, when it is run as a service: kept to a size, the one before it beside it. */

let place: string;
let path: string;
beforeEach(() => {
  place = mkdtempSync(join(tmpdir(), 'op-log-'));
  path = join(place, 'mcp-server.log');
});
afterEach(() => rmSync(place, { recursive: true, force: true }));

describe('the log file', () => {
  it('adds each line to the end, readable by its owner alone', () => {
    writeFileSync(path, 'before\n', { mode: 0o600 });
    const log = LogFile.open(path, 1000);
    log.write('one');
    log.write('two');
    expect(readFileSync(path, 'utf8')).toBe('before\none\ntwo\n');
    rmSync(path);
    LogFile.open(path, 1000).write('new');
    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('starts again once it would pass its size, keeping the one before beside it, and no more', () => {
    const log = LogFile.open(path, 100);
    for (let line = 0; line < 30; line += 1) log.write(`line ${String(line).padStart(2, '0')} ${'x'.repeat(20)}`);
    const now = readFileSync(path, 'utf8');
    const before = readFileSync(`${path}.1`, 'utf8');
    expect(now.length).toBeLessThanOrEqual(100);
    expect(before.length).toBeLessThanOrEqual(100);
    expect(now.endsWith(`line 29 ${'x'.repeat(20)}\n`)).toBe(true);
    // The two together hold the last lines written, in order.
    expect(`${before}${now}`).toContain(`line 26 ${'x'.repeat(20)}\nline 27`);
    expect(existsSync(`${path}.2`)).toBe(false);
    expect(statSync(`${path}.1`).mode & 0o777).toBe(0o600);
  });

  it('counts what was there when it was opened', () => {
    writeFileSync(path, `${'x'.repeat(95)}\n`, { mode: 0o600 });
    LogFile.open(path, 100).write('more than fits');
    expect(readFileSync(path, 'utf8')).toBe('more than fits\n');
    expect(readFileSync(`${path}.1`, 'utf8')).toBe(`${'x'.repeat(95)}\n`);
  });

  it('cuts a line longer than half of it, so that one line never takes all of it', () => {
    const log = LogFile.open(path, 100);
    log.write('y'.repeat(500));
    expect(readFileSync(path, 'utf8')).toBe(`${'y'.repeat(50 - ' [cut]\n'.length)} [cut]\n`);
  });
});
