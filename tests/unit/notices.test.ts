import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A notice that says where the lesson is kept, or what Save will do with it, must be said with what it says of
 * that, or it stays on screen once it is untrue (`src/saving/rule.ts`, P6). The type of `Session.showNotice`
 * sees that no notice is said without saying whether it is such words. A type cannot read the words, so this
 * reads them: every place in the app's code that shows a notice.
 *
 * WHAT THIS DOES NOT SEE. Words that come to a notice from an error's message, which are not written where the
 * notice is shown. Those of a save that failed are the rule of saving's own to show and take away, as the
 * contract says of them. Words given by a name that is not written in capitals, as a variable.
 */

const top = resolve(__dirname, '../..');
const under = (folder: string): string[] =>
  readdirSync(join(top, folder), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? under(join(folder, each.name)) : /\.(ts|svelte)$/.test(each.name) ? [relative(top, join(top, folder, each.name))] : []));

/**
 * Where words are said with something they say of where the lesson is kept: an add-on that keeps lessons has
 * one file for them, its `telling.ts`, and its own tests play them in the rule's world. To have such words
 * anywhere else, say where here, and have them played as an add-on's are.
 */
const SAID_OF_KEEPING_IN = /^src\/addons\/[a-z-]+\/telling\.ts$/;

/** Words that speak of where a lesson is kept or saved, or of what Save will do. */
const OF_KEEPING = /\bSave will\b|\bkept\b|\b(is|are|was|were) (not |no longer )?saved\b|\bnot saved\b|\bFile > Save to\b|\bChoose File > Save\b/;

/** Notices that have such words and are rightly said to say nothing of where the lesson is kept, each with why. Nothing is to be added here without its reason. */
const ALL_THE_SAME: Record<string, string> = {
  'Nothing that is selected can be saved to the library.': 'It is of the library, not of the lesson.',
};

/** Each showing of a notice in a file: what is between the brackets of `showNotice(…)`, whatever is quoted in it. */
function shown(source: string): string[] {
  const found: string[] = [];
  for (let at = source.indexOf('.showNotice('); at !== -1; at = source.indexOf('.showNotice(', at + 1)) {
    let depth = 1;
    let end = at + '.showNotice('.length;
    for (let quote: string | null = null; depth > 0; end++) {
      const char = source[end]!;
      if (quote !== null) {
        if (char === '\\') end++;
        else if (char === quote) quote = null;
        // What a template works out is code again, to its closing bracket: none here has a bracket of its own inside one.
        else if (quote === '`' && char === '$' && source[end + 1] === '{') end = source.indexOf('}', end);
      } else if (char === "'" || char === '"' || char === '`') quote = char;
      else if (char === '(') depth++;
      else if (char === ')') depth--;
    }
    found.push(source.slice(at + '.showNotice('.length, end - 1));
  }
  return found;
}

/** What a name written in capitals stands for, wherever in the app it is given: `const SAVE_AS = '…';`. */
function named(name: string, sources: readonly string[]): string {
  for (const source of sources) {
    const given = new RegExp(`const ${name}(: [^=]+)? = ([^;]+);`).exec(source);
    if (given) return given[2]!;
  }
  return '';
}

describe('a notice', () => {
  const files = under('src');
  const sources = files.map((file) => readFileSync(join(top, file), 'utf8'));
  const all = files.flatMap((file, n) => shown(sources[n]!).map((said) => ({ file, said })));

  it('is found by this test wherever the app shows one', () => {
    // As many as the code has of the words themselves, but for where the session and the add-on say what `showNotice` is.
    const written = sources.join('\n').match(/showNotice\(/g)!.length;
    expect(all.length).toBe(written - 2);
    expect(all.length).toBeGreaterThan(30);
  });

  it('that says something of where the lesson is kept is said in the one place for such words', () => {
    const elsewhere = all.filter(({ file, said }) => !/,\s*NOT_OF_KEEPING,?\s*$/.test(said) && !SAID_OF_KEEPING_IN.test(file));
    expect(elsewhere).toEqual([]);
  });

  it('that is said to say nothing of where the lesson is kept has no words of where it is kept, or of what Save will do', () => {
    const plain = all.filter(({ said }) => /,\s*NOT_OF_KEEPING,?\s*$/.test(said));
    const withNames = plain.map(({ file, said }) => ({ file, said, words: [said, ...[...said.matchAll(/\b[A-Z][A-Z_]{2,}\b/g)].map(([name]) => named(name!, sources))].join(' ') }));
    const ofKeeping = withNames.filter(({ words }) => OF_KEEPING.test(words) && !Object.keys(ALL_THE_SAME).some((known) => words.includes(known)));
    expect(ofKeeping.map(({ file, said }) => `${file}: ${said}`)).toEqual([]);
  });

  it('is tested by words that this test would find: the words that stayed on screen untrue are such words', () => {
    for (const once of ['The lesson in this window is kept nowhere yet: Save will keep it as a new file.', 'The file in Google Drive may be newer: Save will ask before replacing it.', '“Cells.op” was not saved. Choose File > Save to try again.']) {
      expect(once).toMatch(OF_KEEPING);
    }
  });
});
