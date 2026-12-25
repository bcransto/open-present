import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Words a teacher sees are spelled the American way: "color", "center", "gray". The names in the code, and
 * what a lesson's file holds, keep the spelling they have, and so do the notes in the code.
 *
 * What a teacher can see is taken to be any words written out in the app's own code, the command-line tool or
 * the MCP server: in quotes, or between the tags of a screen. A name in the code that happens to be in quotes,
 * as a file's name or a class's is, is one word with no capital and no space, and is passed over.
 */

const BRITISH = /\b(?:centre[sd]?|centring|colour(?:s|ed|ing|less)?|grey(?:s|ed|ish)?|labell(?:ed|ing)|cancell(?:ed|ing)|metres?|behaviour|favour\w*|neighbour\w*|honour\w*|organis\w+|recognis\w+|realis\w+|analys(?:e|ed|ing)|licence|programme|dialogue|catalogue|whilst|amongst|learnt|spelt)\b/i;
const WRITTEN_OUT = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>[^<>{}\n]+</g;
const A_NAME_IN_THE_CODE = /^[a-z0-9_./#:-]+$/;

function filesUnder(folder: URL): URL[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const at = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, folder);
    return entry.isDirectory() ? filesUnder(at) : /\.(ts|svelte|html)$/.test(entry.name) ? [at] : [];
  });
}

/** Every stretch of words written out in a file, outside its notes, with the line it is on. */
function writtenOutIn(file: URL): Array<{ line: number; words: string }> {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((text, index) => {
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(text)) return [];
      const code = text.split(' // ')[0]!;
      // What is worked out inside a stretch of words is code, and its names are the code's.
      return [...code.matchAll(WRITTEN_OUT)].map((match) => ({ line: index + 1, words: match[0].slice(1, -1).replace(/\$\{[^}]*\}/g, '…') }));
    })
    .filter(({ words }) => !A_NAME_IN_THE_CODE.test(words));
}

describe('the words a teacher sees', () => {
  it('are spelled the American way, in the app, the command-line tool and the MCP server', () => {
    const root = new URL('../../', import.meta.url);
    const files = ['src/', 'cli/', 'mcp/'].flatMap((folder) => filesUnder(new URL(folder, root))).concat(new URL('index.html', root));
    const british = files.flatMap((file) =>
      writtenOutIn(file)
        .filter(({ words }) => BRITISH.test(words))
        .map(({ line, words }) => `${fileURLToPath(file).slice(fileURLToPath(root).length)}:${line}: ${words}`),
    );
    expect(british).toEqual([]);
  });

  it('are looked for where they are: a word in quotes or between tags is found, and a name in the code or a note is not', () => {
    const found = (text: string): boolean => [...text.matchAll(WRITTEN_OUT)].some((match) => !A_NAME_IN_THE_CODE.test(match[0].slice(1, -1)) && BRITISH.test(match[0]));
    expect(found("{ name: 'Align centre' }")).toBe(true);
    expect(found("{ name: 'Grey' }")).toBe(true);
    expect(found('<span>Another colour</span>')).toBe(true);
    expect(found("import { isPickedColour } from './colour';")).toBe(false);
    expect(found('<span class="label" id="text-colour-label">Color</span>')).toBe(false);
  });
});
