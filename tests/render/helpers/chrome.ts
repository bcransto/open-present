import { execFileSync } from 'node:child_process';

/**
 * The copies of Chrome that a process has started itself, by their process
 * ids. An engine's Chrome is one of these, in whatever process started the
 * engine, so a test can stop it or end it as a crash or a hang would.
 *
 * This file is run by Node as it is, with its types stripped, by a helper
 * that runs as a program of its own.
 */
export function chromesStartedBy(parent: number): number[] {
  const table = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command=']).toString();
  const chromes: number[] = [];
  for (const line of table.split('\n')) {
    const found = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (found && Number(found[2]) === parent && /chrom/i.test(found[3]!)) chromes.push(Number(found[1]));
  }
  return chromes;
}

/** Whether a process is still there. */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Where a process is listening for connections over the network, as
 * address:port. lsof says nothing, and fails, for a process listening nowhere.
 */
export function listeningBy(pid: number): string[] {
  let table = '';
  try {
    table = execFileSync('lsof', ['-a', '-p', String(pid), '-iTCP', '-sTCP:LISTEN', '-P', '-n', '-F', 'n']).toString();
  } catch {
    return [];
  }
  return table
    .split('\n')
    .filter((line) => line.startsWith('n'))
    .map((line) => line.slice(1));
}
