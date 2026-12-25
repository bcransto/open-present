import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A notice that says where the lesson is kept, or what Save will do with it, must be said with what it says of
 * that, or it stays on screen once it is untrue (`src/saving/rule.ts`, P6).
 *
 * WHAT THE COMPILER HOLDS. Words are put in the notice bar by `Session.showNotice`, which does not compile
 * without what the words say of keeping, or `NOT_OF_KEEPING`. The other words that reach the bar are the rule
 * of saving's own, of a save that failed or is taking long. That there is no third way is the first thing
 * this test holds: the session sets what the bar shows in one place, as the rule says to.
 *
 * WHAT THIS TEST HOLDS, by reading the app's code as the TypeScript compiler does. It is two nets, and each
 * has holes, which are said here.
 *
 * 1. Words said with a claim are made in one place. A call of `showNotice` gives `NOT_OF_KEEPING`, unless it is
 *    the one in `tell`, in an add-on's `telling.ts`. A call of `tell` is given what `WORDS.…(…)` made, and
 *    nothing else. The rule of saving is told of words (`is: 'told'`) by the session alone. So a sentence with
 *    a claim is one of an add-on's `WORDS`, each of which that add-on's tests play, with its claim, in the
 *    world the rule is tested in: only that playing can find a claim that is wrong for its sentence.
 *    Holes: a function called `tell` outside the add-ons; `showNotice` or `tell` reached under another
 *    name; a cast.
 *
 * 2. Words said with `NOT_OF_KEEPING` have no word of saving or keeping in them (`OF_KEEPING`), but for those
 *    listed with a reason (`ALL_THE_SAME`). The words of a call are every piece of writing in what it is
 *    given: quoted, in a template, or reached through a name, to wherever in the app that name is given its
 *    value. A function that shows what it is handed is followed to each of its calls, by its name.
 *    Holes: words that come from an error's message, from what a function gives back, or from anything else
 *    worked out as the app runs; a sentence of keeping that has none of the listed words in it. And the words of a save that failed, which are the rule's own kind and
 *    are not read here at all.
 */

/** Words of saving or keeping. A notice with none of these can still be of keeping: this is a net, not a proof. */
const OF_KEEPING = /\b(?:sav(?:e|es|ed|ing)|unsaved|kept|keeps?|keeping|stor(?:e|es|ed|ing))\b/i;

/** Notices that have such words and are rightly said to say nothing of where the lesson is kept, each by some of its words, with why. Nothing is to be added here without its reason. */
const ALL_THE_SAME: Record<string, string> = {
  'saved to the library': 'It is of the library, not of the lesson.',
  'saved by a newer version of OpenPresent': 'It is so of the lesson for as long as that lesson is in the window, and goes when another is opened.',
  'File > Save As keeps the lesson in this window on this Mac.': 'It says what Save As does, which is always so.',
  'save it on this Mac, and put the file in Google Drive': 'It says what the teacher can do, and nothing of the lesson in the window.',
  '” to Google Drive…': 'It says a save is under way. How the save ends takes its place, and it goes if the add-on is turned off.',
};

interface Read {
  /** Where the session sets what the notice bar shows, otherwise than as the rule of saving says to. */
  setElsewhere: string[];
  /** Words said with a claim, or handed to the rule, otherwise than in the one place for it. */
  outOfPlace: string[];
  /** Words said to be not of keeping that have a word of saving or keeping in them. */
  ofKeeping: string[];
}

/** Reads the app's code, given as each file's path and what is in it. */
function read(sources: ReadonlyMap<string, string>): Read {
  const parsed = new Map(
    [...sources].map(([file, text]) => {
      // Of a screen, its script: the rest is put out, with its line breaks kept so that a line is the line it was.
      const script = file.endsWith('.svelte') ? text.replace(/^[\s\S]*?<script[^>]*>|<\/script>[\s\S]*$/g, (out) => out.replace(/[^\n]/g, ' ')) : text;
      return [file, ts.createSourceFile(`${file}.ts`, script, ts.ScriptTarget.Latest, true)] as const;
    }),
  );
  const at = (node: ts.Node, file: string): string => `${file}:${parsed.get(file)!.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  const each = <Kind extends ts.Node>(is: (node: ts.Node) => node is Kind, does: (node: Kind, file: string) => void): void => {
    for (const [file, source] of parsed) {
      const visit = (node: ts.Node): void => {
        if (is(node)) does(node, file);
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  };
  /** The name a call is made by: `say` of `say(…)`, `showNotice` of `session.showNotice(…)`, `#report` of `this.#report(…)`. */
  const called = (call: ts.CallExpression): string | null =>
    ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : null;
  type Func = ts.FunctionDeclaration | ts.MethodDeclaration | ts.ArrowFunction | ts.FunctionExpression;
  const isFunc = (node: ts.Node): node is Func => ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node);
  const nameOf = (func: Func): string | null =>
    (ts.isFunctionDeclaration(func) || ts.isMethodDeclaration(func)) && func.name && (ts.isIdentifier(func.name) || ts.isPrivateIdentifier(func.name))
      ? func.name.text
      : ts.isVariableDeclaration(func.parent) && ts.isIdentifier(func.parent.name)
        ? func.parent.name.text
        : null;
  const funcAround = (node: ts.Node): Func | null => {
    for (let around = node.parent; around; around = around.parent) if (isFunc(around)) return around;
    return null;
  };

  // ---- What the notice bar shows is set in one place ----
  const setElsewhere: string[] = [];
  each(ts.isBinaryExpression, (set, file) => {
    const sets = set.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(set.left) && set.left.name.text === '#notice';
    if (!sets || file !== 'src/ui/session.svelte.ts') return;
    const around = funcAround(set);
    if (!around || nameOf(around) !== '#carryOut') setElsewhere.push(at(set, file));
  });

  // ---- 1. Words said with a claim are made in one place ----
  const outOfPlace: string[] = [];
  const inTelling = (file: string): boolean => /^src\/addons\/[a-z-]+\/telling\.ts$/.test(file);
  /** Whether this is what `WORDS.…(…)` made, or one or other of two such. */
  const madeByWords = (given: ts.Expression): boolean => {
    if (ts.isParenthesizedExpression(given)) return madeByWords(given.expression);
    if (ts.isConditionalExpression(given)) return madeByWords(given.whenTrue) && madeByWords(given.whenFalse);
    return ts.isCallExpression(given) && ts.isPropertyAccessExpression(given.expression) && ts.isIdentifier(given.expression.expression) && given.expression.expression.text === 'WORDS';
  };
  each(ts.isCallExpression, (call, file) => {
    if (called(call) === 'showNotice') {
      const of = call.arguments[1];
      if (of && ts.isIdentifier(of) && of.text === 'NOT_OF_KEEPING') return;
      const around = funcAround(call);
      const inTell = inTelling(file) && around !== null && nameOf(around) === 'tell' && of?.getText() === 'told.of';
      if (!inTell) outOfPlace.push(`${at(call, file)}: showNotice is given ${of?.getText() ?? 'no claim'}`);
    } else if (called(call) === 'tell' && ts.isIdentifier(call.expression) && file.startsWith('src/addons/')) {
      if (!call.arguments[1] || !madeByWords(call.arguments[1])) outOfPlace.push(`${at(call, file)}: tell is given ${call.arguments[1]?.getText() ?? 'nothing'}`);
    }
  });
  each(ts.isObjectLiteralExpression, (made, file) => {
    const told = made.properties.some((property) => ts.isPropertyAssignment(property) && property.name.getText() === 'is' && ts.isStringLiteral(property.initializer) && property.initializer.text === 'told');
    if (told && file !== 'src/ui/session.svelte.ts') outOfPlace.push(`${at(made, file)}: the rule of saving is told of words otherwise than by the session`);
  });

  // ---- 2. Words said to be not of keeping have no word of saving or keeping ----
  /** Where each name is given a value: in its own file, and where it is brought in from another, in any file that gives a name so. */
  const given = new Map<string, Map<string, ts.Expression[]>>([...parsed.keys()].map((file) => [file, new Map()]));
  each(ts.isVariableDeclaration, (declared, file) => {
    if (!ts.isIdentifier(declared.name) || !declared.initializer) return;
    const names = given.get(file)!;
    names.set(declared.name.text, [...(names.get(declared.name.text) ?? []), declared.initializer]);
  });
  const broughtIn = new Map<string, Set<string>>([...parsed.keys()].map((file) => [file, new Set()]));
  each(ts.isImportSpecifier, (specifier, file) => void broughtIn.get(file)!.add((specifier.propertyName ?? specifier.name).text));
  /** The functions that show what they are handed, by name, with which of the things they are handed it is. */
  const tellers = new Map<string, Set<number>>([['showNotice', new Set([0])]]);
  let more = false;
  /** Every piece of writing in what is given, with where it is written. */
  const pieces = (expression: ts.Node, file: string, seen = new Set<ts.Node>()): Array<{ words: string; where: string }> => {
    if (seen.has(expression)) return [];
    seen.add(expression);
    if (ts.isStringLiteralLike(expression) || ts.isTemplateHead(expression) || ts.isTemplateMiddle(expression) || ts.isTemplateTail(expression)) return [{ words: expression.text, where: at(expression, file) }];
    if (ts.isIdentifier(expression)) {
      const name = expression.text;
      // Handed to the function this is in: that function shows what it is handed, and its calls are read.
      for (let around = funcAround(expression); around; around = funcAround(around)) {
        const index = around.parameters.findIndex((parameter) => ts.isIdentifier(parameter.name) && parameter.name.text === name);
        if (index === -1) continue;
        const teller = nameOf(around);
        if (teller !== null && !tellers.get(teller)?.has(index)) {
          tellers.set(teller, new Set([...(tellers.get(teller) ?? []), index]));
          more = true;
        }
        return [];
      }
      const here = given.get(file)!.get(name) ?? [];
      const elsewhere = broughtIn.get(file)!.has(name) ? [...given].flatMap(([other, names]) => (other === file ? [] : (names.get(name) ?? []).map((value) => ({ value, file: other })))) : [];
      return [...here.map((value) => ({ value, file })), ...elsewhere].flatMap((each) => pieces(each.value, each.file, seen));
    }
    // What a call gives back, and what is read out of a thing by name, is worked out as the app runs.
    if (ts.isCallExpression(expression) || isFunc(expression)) return [];
    if (ts.isPropertyAccessExpression(expression)) return [];
    if (ts.isElementAccessExpression(expression)) return pieces(expression.expression, file, seen);
    const within: Array<{ words: string; where: string }> = [];
    ts.forEachChild(expression, (child) => void within.push(...pieces(child, file, seen)));
    return within;
  };
  const shown = new Map<string, string>();
  do {
    more = false;
    each(ts.isCallExpression, (call, file) => {
      const name = called(call);
      const handed = name === null ? undefined : tellers.get(name);
      if (!handed) return;
      // Words said with a claim are the other net's.
      if (name === 'showNotice' && !(call.arguments[1] && ts.isIdentifier(call.arguments[1]) && call.arguments[1].text === 'NOT_OF_KEEPING')) return;
      for (const index of handed) if (call.arguments[index]) for (const { words, where } of pieces(call.arguments[index], file)) shown.set(where, words);
    });
  } while (more);
  const ofKeeping = [...shown].filter(([, words]) => OF_KEEPING.test(words) && !Object.keys(ALL_THE_SAME).some((known) => words.includes(known))).map(([where, words]) => `${where}: ${words}`);
  return { setElsewhere, outOfPlace, ofKeeping };
}

const top = resolve(__dirname, '../..');
const under = (folder: string): string[] =>
  readdirSync(join(top, folder), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? under(join(folder, each.name)) : /\.(ts|svelte)$/.test(each.name) ? [join(folder, each.name)] : []));

describe('a notice', () => {
  const app = read(new Map(under('src').map((file) => [file, readFileSync(join(top, file), 'utf8')])));

  it('is put in the notice bar by the session in one place, as the rule of saving says to, and nowhere else', () => {
    expect(app.setElsewhere).toEqual([]);
    const session = (...lines: string[]): Read => read(new Map([['src/ui/session.svelte.ts', ['class Session {', '  #notice: string | null = null;', ...lines, '}'].join('\n')]]));
    expect(session('  #carryOut(todo: ToDo[]): void {', '    for (const each of todo) if (each.do === \'notice\') this.#notice = each.text;', '  }').setElsewhere).toEqual([]);
    expect(session('  #tell(message: string): void {', '    this.#notice = message;', '  }').setElsewhere).toEqual(['src/ui/session.svelte.ts:4']);
  });

  it('that is said with something it says of where the lesson is kept is made in the one place for such words', () => {
    expect(app.outOfPlace).toEqual([]);
  });

  it('that is said to say nothing of where the lesson is kept has no word of saving or keeping, where this test can read its words', () => {
    expect(app.ofKeeping).toEqual([]);
  });

  /** An app of two files: an add-on's `telling.ts` as it is in outline, and one other file. */
  const telling = [
    "export const TRY_AGAIN = 'Choose File > Save to try again.';",
    'export const WORDS = { keptNowhere: (name: string) => ({ text: `“${name}” is kept nowhere.`, of: { kept: null } }) };',
    'export function tell(session: Session, told: Told): void {',
    '  session.showNotice(told.text, told.of);',
    '}',
    'export function say(session: Session, error: unknown, otherwise: string): void {',
    '  session.showNotice(error instanceof Error ? error.message : otherwise, NOT_OF_KEEPING);',
    '}',
  ];
  const withFile = (file: string, ...lines: string[]): Read => read(new Map([['src/addons/an-add-on/telling.ts', telling.join('\n')], [file, lines.join('\n')]]));
  const elsewhere = (...lines: string[]): Read => withFile('src/addons/an-add-on/opening.ts', "import { TRY_AGAIN, WORDS, say, tell } from './telling';", ...lines);

  it('is read rightly where nothing is wrong: the one place, words made there, and plain words', () => {
    expect(elsewhere("tell(session, WORDS.keptNowhere('Cells'));", 'tell(session, dirty ? WORDS.keptNowhere(a) : WORDS.keptNowhere(b));', "session.showNotice('Opening the lesson…', NOT_OF_KEEPING);", "say(session, error, 'The lesson could not be opened.');")).toMatchObject({ outOfPlace: [], ofKeeping: [] });
  });

  it('with a claim is found when it is said anywhere but the one place', () => {
    const found = (...lines: string[]): number => elsewhere(...lines).outOfPlace.length;
    expect(found("session.showNotice('It is kept nowhere.', { kept: null });")).toBe(1);
    expect(found("session.showNotice('It is kept nowhere.');")).toBe(1);
    expect(found("this.showNotice(message, claim);")).toBe(1);
    expect(found("tell(session, { text: 'It is kept nowhere.', of: { kept: null } });")).toBe(1);
    expect(found('const told = WORDS.keptNowhere(name);', 'tell(session, told);')).toBe(1);
    expect(found("this.#saving.on({ is: 'told', text: 'It is kept nowhere.', of: NOT_OF_KEEPING });")).toBe(1);
    // A new teller beside `tell`, in the add-on's own `telling.ts`, with a claim of its own.
    expect(read(new Map([['src/addons/an-add-on/telling.ts', [...telling, 'export function sayKept(session: Session): void {', "  session.showNotice('It is saved in Drive.', { notKept: place });", '}'].join('\n')]])).outOfPlace).toHaveLength(1);
    // The same call as the add-on's own, in a file that is not an add-on's `telling.ts`.
    expect(withFile('src/ui/telling.ts', 'export function tell(session: Session, told: Told): void {', '  session.showNotice(told.text, told.of);', '}').outOfPlace).toHaveLength(1);
  });

  it('that is said to say nothing of keeping is found when it has words of it: written where it is shown, under a name, in a template, or handed to a function that shows it', () => {
    const found = (...lines: string[]): number => elsewhere(...lines).ofKeeping.length;
    for (const words of ['The lesson has been saved.', 'Save As will ask where.', 'This lesson has unsaved changes.', '“Cells” could not be saved.', 'It is stored nowhere: Save asks where.', 'The lesson in this window is kept nowhere yet.', 'Saving the lesson…']) {
      expect(found(`session.showNotice('${words}', NOT_OF_KEEPING);`), words).toBe(1);
    }
    expect(found("const words = 'It was not saved.';", 'session.showNotice(words, NOT_OF_KEEPING);')).toBe(1);
    expect(found('session.showNotice(`It went wrong. ${TRY_AGAIN}`, NOT_OF_KEEPING);')).toBe(1);
    expect(found('session.showNotice(`“${name}” was not saved.`, NOT_OF_KEEPING);')).toBe(1);
    expect(found("session.showNotice(ok ? 'Done.' : 'It was not saved.', NOT_OF_KEEPING);")).toBe(1);
    expect(found("say(session, error, 'The lesson could not be saved to Google Drive.');")).toBe(1);
    expect(found("const SAID = { one: 'Both pens are there.', none: 'Nothing was saved.' };", 'session.showNotice(SAID[how], NOT_OF_KEEPING);')).toBe(1);
    // A function of the session's own that shows what it is handed, called through `this`.
    expect(withFile('src/ui/session.svelte.ts', 'class Session {', '  #tell(message: string): void {', '    this.showNotice(message, NOT_OF_KEEPING);', '  }', '  open(): void {', "    this.#tell('This version cannot save it.');", '  }', '}').ofKeeping).toHaveLength(1);
    // And in the script of a screen.
    expect(withFile('src/ui/Bar.svelte', '<script lang="ts">', "  session.showNotice('It is not saved.', NOT_OF_KEEPING);", '</script>', '<p>Save</p>').ofKeeping).toEqual(["src/ui/Bar.svelte:2: It is not saved."]);
  });

  it('is not found in these ways, which the head of this file says: so that what it says it cannot read is so', () => {
    // Words from an error's message; a sentence of keeping with none of the listed words; a claim that is wrong for its sentence.
    expect(
      elsewhere(
        'try { go(); } catch (error) { session.showNotice((error as Error).message, NOT_OF_KEEPING); }',
        "session.showNotice('This lesson has no home yet: ⌘S will ask for one.', NOT_OF_KEEPING);",
        "session.showNotice(wordsFor('not saved'), NOT_OF_KEEPING);",
      ),
    ).toMatchObject({ outOfPlace: [], ofKeeping: [] });
    const wrongClaim = telling.map((line) => line.replace('of: { kept: null }', 'of: { notKept: place }'));
    expect(read(new Map([['src/addons/an-add-on/telling.ts', wrongClaim.join('\n')]]))).toMatchObject({ outOfPlace: [], ofKeeping: [] });
  });
});
