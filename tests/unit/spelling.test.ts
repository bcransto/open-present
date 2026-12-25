import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readStepKinds } from '../../mcp/step-shapes.ts';

/**
 * Words a teacher sees, and words the MCP server gives Claude, are American: "color", "center", "gray", and
 * "trash", "checked" and "erase" where a British hand writes "bin", "ticked" and "rub out". The names in the
 * code, and what a lesson's file holds, keep the spelling they have, and so do the notes in the code that
 * nobody but its reader sees.
 *
 * What is seen is taken to be three things. Any words written out in the app's own code, the command-line
 * tool or the MCP server: in quotes, or between the tags of a screen. The words of a screen that stand on
 * lines of their own, between its tags. And the note above each kind of step, which `list_steps` gives Claude.
 *
 * A name in the code that is in quotes is not seen. Each such name that a British hand spelled is listed
 * here (`NAMES_KEPT`), so that a label of one small word, as 'centre' would be, is not passed over as a name.
 */

const BRITISH =
  /\b(?:centre[sd]?|centring|colour(?:s|ed|ing|less)?|grey(?:s|ed|ish)?|labell(?:ed|ing)|cancell(?:ed|ing)|metres?|behaviour|favour\w*|neighbour\w*|honour\w*|organis\w+|recognis\w+|realis\w+|analys(?:e|ed|ing)|licence|programme|dialogue|catalogue|whilst|amongst|learnt|spelt|(?:the|its|a) bin|tick(?:s|ed|ing)?|untick\w*|rub(?:s|bed|bing)?|rubbers?|anticlockwise|maths|full stops?)\b/i;
const WRITTEN_OUT = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>[^<>{}\n]+</g;
/** Names in the code that keep a British spelling: files, and the ids and classes of a screen's own parts. */
const NAMES_KEPT = new Set(['./colour', 'colour', 'tick', 'text-colour-label', 'arrange-centre-label']);

function filesUnder(folder: URL): URL[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const at = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, folder);
    return entry.isDirectory() ? filesUnder(at) : /\.(ts|svelte|html)$/.test(entry.name) ? [at] : [];
  });
}

interface Seen {
  line: number;
  words: string;
}

/** Every stretch of words written out in some code, outside its notes, with the line it is on. */
function writtenOutIn(code: string): Seen[] {
  return code
    .split('\n')
    .flatMap((text, index) => {
      if (/^\s*(\/\/|\*|\/\*|<!--)/.test(text)) return [];
      // What is worked out inside a stretch of words is code, and its names are the code's.
      return [...text.split(' // ')[0]!.matchAll(WRITTEN_OUT)].map((match) => ({ line: index + 1, words: match[0].slice(1, -1).replace(/\$\{[^}]*\}/g, '…') }));
    })
    .filter(({ words }) => !NAMES_KEPT.has(words));
}

/** The words of a screen that stand on lines of their own: what is left of its markup with the tags, the code in braces and the notes taken out. */
function onLinesOfTheirOwn(screen: string): Seen[] {
  // Each is put out with its line breaks kept, so that what is left is on the line it was on.
  const blank = (text: string): string => text.replace(/[^\n]/g, ' ');
  let markup = screen.replace(/<(script|style)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, blank);
  // Braces nest, as in `{#each list as { name }}`: the innermost are taken out until none is left.
  while (/\{[^{}]*\}/.test(markup)) markup = markup.replace(/\{[^{}]*\}/g, blank);
  return markup
    .replace(/<[^>]*>/g, blank)
    .split('\n')
    .map((words, index) => ({ line: index + 1, words: words.trim() }))
    .filter(({ words }) => words !== '');
}

/** What is seen in a file. */
function seenIn(file: URL): Seen[] {
  const code = readFileSync(file, 'utf8');
  return [...writtenOutIn(code), ...(file.pathname.endsWith('.svelte') ? onLinesOfTheirOwn(code) : [])];
}

/** A step's note as Claude reads it, without the names of the code it gives, which are in backticks. */
const withoutCodeNames = (note: string): string => note.replace(/`[^`]*`/g, '…');

describe('the words a teacher sees, and the words Claude is given', () => {
  const root = new URL('../../', import.meta.url);

  it('are American, in the app, the command-line tool and the MCP server', () => {
    const files = ['src/', 'cli/', 'mcp/'].flatMap((folder) => filesUnder(new URL(folder, root))).concat(new URL('index.html', root));
    const british = files.flatMap((file) =>
      seenIn(file)
        .filter(({ words }) => BRITISH.test(words))
        .map(({ line, words }) => `${fileURLToPath(file).slice(fileURLToPath(root).length)}:${line}: ${words}`),
    );
    expect(british).toEqual([]);
  });

  it('are American in the note above each kind of step, which list_steps gives', () => {
    const kinds = readStepKinds();
    expect(kinds.length).toBeGreaterThan(40);
    const british = kinds.flatMap(({ name, group, about }) => [group, withoutCodeNames(about)].filter((words) => BRITISH.test(words)).map((words) => `${name}: ${BRITISH.exec(words)![0]}: ${words}`));
    expect(british).toEqual([]);
  });

  it('are looked for where they are: in quotes, between tags, on a line of a screen, and in a label of one small word; and not in a name the code keeps, or a note', () => {
    const found = (code: string, screen = false): boolean => [...writtenOutIn(code), ...(screen ? onLinesOfTheirOwn(code) : [])].some(({ words }) => BRITISH.test(words));
    expect(found("{ name: 'Align centre' }")).toBe(true);
    expect(found("{ name: 'Grey' }")).toBe(true);
    expect(found("{ label: 'centre' }")).toBe(true);
    expect(found('<span>Another colour</span>')).toBe(true);
    expect(found('<p>\n  Put it in the bin there,\n  or rub it out.\n</p>', true)).toBe(true);
    expect(found('<p>\n  Leave Drive {ticked ? 1 : 2} as it is.\n</p>', true)).toBe(false);
    expect(found("'Leave Drive ticked when Google asks.'")).toBe(true);
    expect(found("import { isPickedColour } from './colour';")).toBe(false);
    expect(found('<span class="label" id="text-colour-label">Color</span>')).toBe(false);
    expect(found('  // The grey around the page is the colour of the bin.')).toBe(false);
    expect(found("PATH: '/usr/bin:/bin'")).toBe(false);
    expect(withoutCodeNames('Puts objects at the center of the page: `centreOnPage`.')).not.toMatch(BRITISH);
  });
});
