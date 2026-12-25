import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * A test waits for the thing it needs and not for a time (README, Tests). Where one does wait a fixed time,
 * the line above says which kind of wait it is and why, in these words: `// Fixed wait (kind): why.` This test
 * looks for fixed waits in the tests and fails on one that does not say, so that the record of them is where
 * they are and does not fall behind them.
 *
 * WHAT IT FINDS. It reads each `.ts` file under `tests/` as the TypeScript compiler does, so a call is found
 * however it is laid out. A fixed wait is a call of `waitForTimeout`; of `setTimeout` or `setInterval`, bare
 * or of `window`, `globalThis` or `self`, with a time other than none; of `setTimeout` or `scheduler.wait`
 * from `node:timers/promises`; or of a helper that waits. A helper is a function with a name, in the tests,
 * that makes such a call itself: straight in its body, or in what it hands to `new Promise`, `evaluate`,
 * `then`, `map`, `forEach` or `all`, which run it there and then. Its uses are found in its own file and in
 * any file that imports it by name. A use must be marked where the helper's own wait is of a kind that can
 * cost something there (`KINDS`).
 *
 * WHAT IT DOES NOT FIND. A wait made by a method that is called through an object, or by a function handed
 * about as a value and called under another name. A function that only gives back something that waits later.
 * Any other way of passing time: a timer of another library, a loop that spins, a command that sleeps. A wait
 * in a file that is not `.ts`. Whether a wait's kind and reason are right is for whoever reads them.
 *
 * A wait of no time at all, which only lets what is already due take its turn, is not a wait for a time. Nor
 * is a time limit (`test.setTimeout`).
 */

/** The kinds there are, what each can cost, and whether a use of a helper that waits so must say so too. */
const KINDS: Record<string, { cost: string; atEachUse: boolean }> = {
  nothing: { atEachUse: true, cost: 'Waits for nothing to happen, which has no moment of its own to wait for. What it guards against could come later than the wait and be passed over.' },
  guess: { atEachUse: true, cost: 'Waits for a thing the test has no way to see, and guesses how long it takes. On a very busy machine the thing can take longer: the test then fails with nothing at fault, or, where the line says so, passes without having tried what it is for.' },
  'app clock': { atEachUse: true, cost: 'Sits through a clock of the app’s own in real time, where the test needs the app to have got past it.' },
  'time itself': { atEachUse: true, cost: 'Time passing is what the test needs: it measures over it, or needs a later time than before.' },
  'stand-in': { atEachUse: false, cost: 'The slowness of a stand-in that is slow on purpose. The test waits on what follows from it, not on this.' },
  'moved clock': { atEachUse: false, cost: 'Under a clock that the test itself moves on, so no time is sat through.' },
  pace: { atEachUse: false, cost: 'Moves as a hand does, a frame at a time.' },
};

const MARK = /^\s*\/\/ Fixed wait \(([a-z -]+)\): \S.*\.$/;

interface Found {
  where: string;
  /** What waits: `a wait`, or the helper that is used. */
  what: string;
  /** The kind its mark gives, `null` if it has no mark, and `undefined` if it needs none. */
  kind: string | null | undefined;
}

/** Finds the fixed waits in some files of tests, given as each file's path and what is in it. */
function fixedWaits(sources: ReadonlyMap<string, string>): { found: Found[]; marksWithNoWait: string[] } {
  const parsed = new Map([...sources].map(([file, text]) => [file, ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)]));
  const lines = new Map([...sources].map(([file, text]) => [file, text.split('\n')]));
  const imported = new Map(
    [...parsed].map(([file, source]) => [
      file,
      new Map(
        source.statements.flatMap((statement) =>
          ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
            ? statement.importClause.namedBindings.elements.map((each) => [each.name.text, { from: (statement.moduleSpecifier as ts.StringLiteral).text, as: (each.propertyName ?? each.name).text }] as const)
            : [],
        ),
      ),
    ]),
  );
  /** The helpers that wait, by the file they are in, with the kind of their own wait once that is known. */
  const helpers = new Map([...sources.keys()].map((file) => [file, new Map<string, string | null>()]));

  const noTime = (time: ts.Expression | undefined): boolean => time === undefined || (ts.isNumericLiteral(time) && Number(time.text) === 0);
  const waitsItself = (call: ts.CallExpression, file: string): boolean => {
    const called = call.expression;
    if (ts.isPropertyAccessExpression(called) && called.name.text === 'waitForTimeout') return true;
    if (ts.isPropertyAccessExpression(called) && called.name.text === 'wait' && ts.isIdentifier(called.expression) && called.expression.text === 'scheduler') return true;
    const bare = ts.isIdentifier(called);
    const timer = bare ? called.text : ts.isPropertyAccessExpression(called) && ts.isIdentifier(called.expression) && ['window', 'globalThis', 'self'].includes(called.expression.text) ? called.name.text : null;
    if (timer !== 'setTimeout' && timer !== 'setInterval') return false;
    // Node's own timer that is waited on is given its time first, and nothing to do.
    const waitedOn = bare && imported.get(file)!.get(timer)?.from === 'node:timers/promises';
    return !noTime(call.arguments[waitedOn ? 0 : 1]);
  };
  /** The helper a call uses, as the file it is in and its name there, if it is a call of one. */
  const helperUsed = (call: ts.CallExpression, file: string): { file: string; name: string } | null => {
    if (!ts.isIdentifier(call.expression)) return null;
    const name = call.expression.text;
    if (helpers.get(file)!.has(name)) return { file, name };
    const from = imported.get(file)!.get(name);
    if (!from?.from.startsWith('.')) return null;
    const there = `${relative('.', resolve(dirname(file), from.from)).replace(/\.ts$/, '')}.ts`;
    return helpers.get(there)?.has(from.as) ? { file: there, name: from.as } : null;
  };
  /** Whether what is handed here is run there and then, as part of whatever hands it. */
  const runAtOnce = (made: ts.Node): boolean => {
    const to = made.parent;
    if (ts.isNewExpression(to) && ts.isIdentifier(to.expression) && to.expression.text === 'Promise') return true;
    return ts.isCallExpression(to) && ts.isPropertyAccessExpression(to.expression) && ['evaluate', 'then', 'map', 'forEach', 'all'].includes(to.expression.name.text);
  };
  /** The name of the function a call is made in, if that function has one. */
  const madeIn = (call: ts.Node): string | null => {
    for (let node = call.parent; node; node = node.parent) {
      if (!(ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node))) continue;
      if (runAtOnce(node)) continue;
      if (ts.isFunctionDeclaration(node)) return node.name?.text ?? null;
      return !ts.isMethodDeclaration(node) && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name) ? node.parent.name.text : null;
    }
    return null;
  };
  const eachCall = (does: (call: ts.CallExpression, file: string) => void): void => {
    for (const [file, source] of parsed) {
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node)) does(node, file);
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  };
  /** The mark above a call: on the line before the one it begins on, or before the one its whole statement begins on. */
  const markOf = (call: ts.Node, file: string): { line: number; kind: string } | null => {
    const source = parsed.get(file)!;
    let statement: ts.Node = call;
    while (statement.parent && !ts.isStatement(statement)) statement = statement.parent;
    for (const node of [call, statement]) {
      const above = source.getLineAndCharacterOfPosition(node.getStart(source)).line - 1;
      const kind = MARK.exec(lines.get(file)![above] ?? '')?.[1];
      if (kind !== undefined) return { line: above, kind };
    }
    return null;
  };

  // A helper is one that waits itself, or that uses one: found until no more are.
  for (let more = true; more; ) {
    more = false;
    eachCall((call, file) => {
      const itself = waitsItself(call, file);
      const used = itself ? null : helperUsed(call, file);
      if (!itself && !used) return;
      const name = madeIn(call);
      if (name === null || helpers.get(file)!.has(name)) return;
      helpers.get(file)!.set(name, itself ? (markOf(call, file)?.kind ?? null) : helpers.get(used!.file)!.get(used!.name)!);
      more = true;
    });
  }

  const found: Found[] = [];
  const marked = new Set<string>();
  eachCall((call, file) => {
    const itself = waitsItself(call, file);
    const used = itself ? null : helperUsed(call, file);
    if (!itself && !used) return;
    const mark = markOf(call, file);
    if (mark) marked.add(`${file}:${mark.line + 1}`);
    const where = `${file}:${parsed.get(file)!.getLineAndCharacterOfPosition(call.getStart()).line + 1}`;
    if (itself) return void found.push({ where, what: 'a wait', kind: mark?.kind ?? null });
    const ofHelper = helpers.get(used!.file)!.get(used!.name);
    // A helper whose own wait says nothing is found out there. One whose wait costs nothing where it is used need not be said again.
    const needed = ofHelper == null || !(ofHelper in KINDS) || KINDS[ofHelper]!.atEachUse;
    found.push({ where, what: used!.name, kind: mark?.kind ?? (needed ? null : undefined) });
  });
  const marksWithNoWait = [...lines].flatMap(([file, text]) => text.flatMap((line, n) => (MARK.test(line) && !marked.has(`${file}:${n + 1}`) ? [`${file}:${n + 1}`] : [])));
  return { found, marksWithNoWait };
}

const top = resolve(__dirname, '../..');
const under = (folder: string): string[] =>
  readdirSync(join(top, folder), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? under(join(folder, each.name)) : each.name.endsWith('.ts') ? [join(folder, each.name)] : []));

/** What is wrong with the fixed waits in some tests: each that does not say what it is, or says a kind there is not. */
const wrong = (sources: ReadonlyMap<string, string>): string[] =>
  fixedWaits(sources)
    .found.filter(({ kind }) => kind === null || (kind !== undefined && !(kind in KINDS)))
    .map(({ where, what }) => `${where}: ${what}`);

describe('a fixed wait in the tests', () => {
  const tests = new Map(under('tests').map((file) => [file, readFileSync(join(top, file), 'utf8')]));

  it('says on the line above it which kind of wait it is, and why; and so does each use of a helper whose wait can cost something where it is used', () => {
    expect(wrong(tests)).toEqual([]);
  });

  it('has no mark where no wait was found', () => {
    expect(fixedWaits(tests).marksWithNoWait).toEqual([]);
  });

  /** One file of tests, with these lines in a test. */
  const inATest = (...lines: string[]): Map<string, string> => new Map([['tests/a.spec.ts', `import { test } from '@playwright/test';\ntest('a', async ({ page }) => {\n${lines.join('\n')}\n});\n`]]);

  it('is found however it is written: each of these, unmarked, is found, and marked, passes', () => {
    const ways = [
      'await page.waitForTimeout(300);',
      'await new Promise((done) => setTimeout(done, 300));',
      'await new Promise((done) => window.setTimeout(done, 300));',
      'await new Promise((done) => globalThis.setTimeout(done, LONG));',
      'await new Promise((done) => setTimeout(done, 300)); // long enough',
      'await new Promise((done) =>\n  setTimeout(\n    done,\n    300,\n  ),\n);',
      'setTimeout(() => page.close(), 400);',
      'const each = setInterval(() => page.reload(), 400);',
      'await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));',
      'if (slowly) await page.waitForTimeout(wait);',
      'await scheduler.wait(300);',
    ];
    for (const way of ways) {
      expect(wrong(inATest(way)), way).toHaveLength(1);
      expect(wrong(inATest('// Fixed wait (guess): for a thing.', way)), way).toEqual([]);
    }
    const nodes = (line: string): Map<string, string> => new Map([['tests/a.test.ts', `import { setTimeout } from 'node:timers/promises';\n${line}\n`]]);
    expect(wrong(nodes('await setTimeout(300);'))).toHaveLength(1);
    expect(wrong(nodes('await setTimeout(0);'))).toEqual([]);
  });

  it('is told from what is no wait for a time', () => {
    for (const not of ['await new Promise((resolve) => setTimeout(resolve));', 'await new Promise((soon) => setTimeout(soon, 0));', 'test.setTimeout(90_000);', 'test.info().setTimeout(90_000);', '// await page.waitForTimeout(300);', 'const words = "await page.waitForTimeout(300)";']) {
      expect(wrong(inATest(not)), not).toEqual([]);
    }
  });

  it('is found at each use of a helper that waits, in the helper’s file and in one that imports it, and through a helper that uses another', () => {
    const helper = "import type { Page } from '@playwright/test';\nexport const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));\nexport async function settle(page: Page): Promise<void> {\n  await sleep(300);\n}\n";
    const user = "import { test } from '@playwright/test';\nimport { settle, sleep as nap } from './helpers/time';\ntest('a', async ({ page }) => {\n  await nap(200);\n  await settle(page);\n});\n";
    const found = wrong(new Map([['tests/render/helpers/time.ts', helper], ['tests/render/a.spec.ts', user]]));
    // The helper's own wait, the helper that uses it, and both uses in the test.
    expect(found).toEqual(['tests/render/helpers/time.ts:2: a wait', 'tests/render/helpers/time.ts:4: sleep', 'tests/render/a.spec.ts:4: sleep', 'tests/render/a.spec.ts:5: settle']);

    const marked = (kind: string): Map<string, string> =>
      new Map([['tests/a.spec.ts', `import { test } from '@playwright/test';\n// Fixed wait (${kind}): as long as it takes.\nconst sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));\ntest('a', async () => {\n  await sleep(200);\n});\n`]]);
    // A use must say so again where the helper's wait can cost something there, and need not where it cannot.
    expect(wrong(marked('nothing'))).toEqual(['tests/a.spec.ts:5: sleep']);
    expect(wrong(marked('pace'))).toEqual([]);
  });

  it('with a kind there is not, or a mark with no wait under it, is found', () => {
    expect(wrong(inATest('// Fixed wait (hope): it will do.', 'await page.waitForTimeout(300);'))).toHaveLength(1);
    expect(fixedWaits(inATest('// Fixed wait (guess): for a thing.', 'await page.reload();')).marksWithNoWait).toEqual(['tests/a.spec.ts:3']);
  });

  it('is not found in these ways, which the head of this file says: so that what it says it does not find is so', () => {
    const through = "import { test } from '@playwright/test';\nconst clock = { sleep: (ms: number) => new Promise((done) => setTimeout(done, ms)) };\nconst later = () => () => new Promise((done) => setTimeout(done, 300));\ntest('a', async () => {\n  await clock.sleep(200);\n  await later()();\n});\n";
    // The two waits themselves are found. The use through an object, and the use of what gives back something that waits, are not.
    expect(wrong(new Map([['tests/a.spec.ts', through]]))).toEqual(['tests/a.spec.ts:2: a wait', 'tests/a.spec.ts:3: a wait']);
  });
});
