import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KEYMAP, describeShortcut } from '../../src/keymap';

const readme = readFileSync(fileURLToPath(new URL('../../README.md', import.meta.url)), 'utf8');

/** The keys listed in the first column of the README's Shortcuts table. */
function keysInReadme(): string[] {
  const section = readme.split('\n## Shortcuts\n')[1]?.split('\n## ')[0] ?? '';
  const keys: string[] = [];
  for (const line of section.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const firstColumn = line.split('|')[1] ?? '';
    for (const match of firstColumn.matchAll(/`([^`]+)`/g)) keys.push(match[1]!);
  }
  return keys;
}

describe('the README', () => {
  it('lists every shortcut in the keymap, and none that are not in it', () => {
    const inKeymap = KEYMAP.map(describeShortcut).sort();
    expect(keysInReadme().sort()).toEqual(inKeymap);
  });

  it('gives the command that opens the app in its own Chrome window', () => {
    expect(readme).toContain('open -na "Google Chrome" --args --app="https://bcransto.github.io/open-present/"');
  });
});
