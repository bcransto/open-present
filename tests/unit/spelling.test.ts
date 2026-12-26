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
 * What is seen is taken to be four things. Any words written out in the app's own code, the command-line
 * tool or the MCP server: in quotes, or between the tags of a screen. Words written out over several lines,
 * as the command-line tool's help and what the MCP server tells Claude it is for. The words of a screen that
 * stand on lines of their own, between its tags. And the note above each kind of step, which `list_steps`
 * gives Claude.
 *
 * WHAT IS NOT LOOKED AT. Words put together from pieces in the code, where no piece is a British word by
 * itself. A label that is, to the letter, one of the names below. Words in a tag's attribute that runs over
 * several lines, or that follow two strokes with a space on each side, which are taken to begin a note. Files
 * that are not `.ts`, `.svelte` or `.html`: a style sheet's `content`, a `.json` file. Words that come from outside the code as it runs: a file's name, what Google answers. A British
 * word that is not in the list below: of words in "-ise" and words that double an "l", only those listed,
 * since most words that end so are spelled the same in both. The README, which is not seen in the app.
 *
 * A name in the code that is in quotes is not seen. Each such name that a British hand spelled is listed
 * here (`NAMES_KEPT`), so that a label of one small word, as 'centre' would be, is not passed over as a name.
 */

const BRITISH =
  /\b(?:centre[sd]?|centring|\w*colour\w*|grey\w*|metres?|behaviour\w*|favour\w*|neighbour\w*|honour\w*|(?:organ|recogn|real|custom|minim|maxim|summar|priorit|final|initial|normal|emphas|apolog|author|categor|optim|special|standard|synchron|util|visual|capital|memor|general|personal|familiar|critic|item|central)is(?:e[sd]?|ing|ations?)|(?:trav|mod|lev|sign|fu|chann|canc|lab|tot|counc|couns|marv|quarr|tunn|dia|pan|pencil|equ|initi)ell(?:ed|ing|ers?|ous)|jewellery|cheques?|analys(?:e|ed|ing)|licence|programme|dialogue|catalogue|whilst|amongst|learnt|spelt|(?<![/\w.-])bins?(?![/\w-]|\.\w)|tick(?:s|ed|ing)?|untick\w*|rub(?:s|bed|bing)?|rubbers?|anticlockwise|maths|full stops?)\b/i;
const WRITTEN_OUT = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>[^<>{}\n]+</g;
/** Names in the code that keep a British spelling: files, and the ids and classes of a screen's own parts. */
const NAMES_KEPT = new Set(['./colour', 'colour', 'tick', 'text-colour-label', 'arrange-centre-label', 'nextColour', './ColourPicker.svelte']);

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
      const wordsIn = (code: string): Seen[] =>
        [...code.matchAll(WRITTEN_OUT)].flatMap((match) => {
          // What is worked out inside a stretch of words is code, and its names are the code's. The words written out in it are seen.
          const workedOut = match[0].startsWith('`') ? [...match[0].matchAll(/\$\{([^}]*)\}/g)].flatMap(([, inner]) => wordsIn(inner!)) : [];
          return [{ line: index + 1, words: match[0].slice(1, -1).replace(/\$\{[^}]*\}/g, '…') }, ...workedOut];
        });
      return wordsIn(text.split(' // ')[0]!);
    })
    .filter(({ words }) => !NAMES_KEPT.has(words));
}

/**
 * The words written out over several lines, between backticks, each line with the line it is on. Notes are
 * put out first, since a note names code between backticks too.
 */
function writtenOverLines(code: string): Seen[] {
  const blank = (text: string): string => text.replace(/[^\n]/g, ' ');
  const withoutNotes = code
    .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, blank)
    .split('\n')
    .map((text) => (/^\s*\/\//.test(text) ? '' : text.split(' // ')[0]!))
    .join('\n');
  return [...withoutNotes.matchAll(/`(?:[^`\\]|\\.)*`/g)]
    .filter((match) => match[0].includes('\n'))
    .flatMap((match) => {
      const first = withoutNotes.slice(0, match.index).split('\n').length;
      return match[0].split('\n').map((words, index) => ({ line: first + index, words: words.replace(/\$\{[^}]*\}/g, '…') }));
    });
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
  return [...writtenOutIn(code), ...writtenOverLines(code), ...(/\.(svelte|html)$/.test(file.pathname) ? onLinesOfTheirOwn(code) : [])];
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
    const found = (code: string, screen = false): boolean => [...writtenOutIn(code), ...writtenOverLines(code), ...(screen ? onLinesOfTheirOwn(code) : [])].some(({ words }) => BRITISH.test(words));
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
    // In what is worked out inside other words, whose names are not seen.
    expect(found("const said = `It is ${dark ? 'grey' : 'white'}.`;")).toBe(true);
    expect(found('const said = `It is ${nextColour(ticked)}.`;')).toBe(false);
    // Words that run over several lines, as the command-line tool's help does, and what the server tells Claude.
    expect(found('const USAGE = `Usage:\n  op draw <lesson.op>\n      Draws the page in the colours it has.\n`;')).toBe(true);
    expect(found('const INSTRUCTIONS = `This server keeps lessons.\nFind one, and put what is not wanted in the bin.`;')).toBe(true);
    expect(found('/**\n * A note that names `code`, and the\n * colour of `more code`.\n */\nconst a = 1;')).toBe(false);
    // Other forms of a word, and a word that follows something other than "the".
    for (const words of ['A colourful page', 'Greyscale', 'Multicoloured', 'Restore it from Drive’s bin.', 'Empty the bins', 'Unticked', 'The behaviours of a button']) expect(found(`'${words}'`), words).toBe(true);
    for (const words of ['Customise the page', 'It is minimised', 'Organisation', 'Travelling', 'Labelled', 'Cancelling', 'A modelling tool', 'Pay by cheque']) expect(found(`'${words}'`), words).toBe(true);
    for (const words of ['A colorful page', 'Grayscale', 'tsc --bin', 'a binary file', 'the cabin', 'a sticker', 'Otherwise it will rise', 'A precise promise', 'Customize it', 'Traveling', 'It is spelled so', 'Selling and telling', 'A parallel line']) expect(found(`'${words}'`), words).toBe(false);
    expect(withoutCodeNames('Puts objects at the center of the page: `centreOnPage`.')).not.toMatch(BRITISH);
  });
});
