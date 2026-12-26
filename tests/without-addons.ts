/**
 * Takes each add-on out of a copy of the project, as the README says one is taken out, and then all of them
 * out of one copy, and runs the type check and the unit tests in each: `npm run test:without-addons`, which
 * `npm run test:all` runs too.
 *
 * An add-on is taken out by deleting its folder in `src/addons/`, its lines in `src/addons/index.ts` (what
 * brings in anything of it, and its entry in the list), its own tests in `tests/unit/addons/`, and the render
 * tests named for it: those whose names begin with the first word of its name. If the app's own code or tests
 * need an add-on, this fails. The render tests are not run in the copy: that it compiles and that the unit
 * tests pass is what is held.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import ts from 'typescript';

const top = resolve(import.meta.dirname, '..');

/** `src/addons/index.ts` without an add-on: nothing brought in from its folder, and no entry in the list that names it or anything brought in from it. */
export function withoutAddon(index: string, name: string): string {
  const source = ts.createSourceFile('index.ts', index, ts.ScriptTarget.Latest, true);
  const fromIt = (text: string): boolean => text.startsWith(`./${name}/`) || text === `./${name}`;
  const cut: Array<[from: number, to: number]> = [];
  const broughtIn: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !fromIt((statement.moduleSpecifier as ts.StringLiteral).text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (statement.importClause?.name) broughtIn.push(statement.importClause.name.text);
    if (bindings && ts.isNamespaceImport(bindings)) broughtIn.push(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) broughtIn.push(...bindings.elements.map((each) => each.name.text));
    // With the notes above it, which are of it.
    cut.push([statement.getFullStart(), statement.getEnd()]);
  }
  const names = (node: ts.Node): boolean => {
    if (ts.isStringLiteralLike(node) && (node.text === name || fromIt(node.text))) return true;
    if (ts.isIdentifier(node) && broughtIn.includes(node.text)) return true;
    return ts.forEachChild(node, names) ?? false;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isArrayLiteralExpression(node)) {
      for (const [n, entry] of node.elements.entries()) {
        if (!names(entry)) continue;
        // With its notes, and the comma after it.
        const after = node.elements[n + 1]?.getFullStart() ?? index.indexOf(',', entry.getEnd()) + 1;
        cut.push([entry.getFullStart(), Math.max(after, entry.getEnd())]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return cut.sort((a, b) => b[0] - a[0]).reduce((text, [from, to]) => text.slice(0, from) + text.slice(to), index);
}

/** A copy of the project as it stands, less what git does not keep, with the packages the project has. */
function copy(): string {
  const to = mkdtempSync(join(tmpdir(), 'open-present-without-'));
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: top, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const file of files) {
    mkdirSync(dirname(join(to, file)), { recursive: true });
    try {
      cpSync(join(top, file), join(to, file));
    } catch {
      // A file git knows of that has been deleted here and not yet in git: it is not part of the project as it stands.
    }
  }
  symlinkSync(join(top, 'node_modules'), join(to, 'node_modules'));
  return to;
}

function takeOut(project: string, name: string): void {
  rmSync(join(project, 'src/addons', name), { recursive: true });
  rmSync(join(project, 'tests/unit/addons', name), { recursive: true, force: true });
  for (const test of readdirSync(join(project, 'tests/render'))) if (test.startsWith(`${name.split('-')[0]}-`)) rmSync(join(project, 'tests/render', test), { recursive: true });
  const index = join(project, 'src/addons/index.ts');
  writeFileSync(index, withoutAddon(readFileSync(index, 'utf8'), name));
}

if (import.meta.main) {
  const addons = readdirSync(join(top, 'src/addons'), { withFileTypes: true }).flatMap((each) => (each.isDirectory() ? [each.name] : []));
  let failed = false;
  for (const out of [...addons.map((each) => [each]), ...(addons.length > 1 ? [addons] : [])]) {
    const name = out.join(' and ');
    const project = copy();
    for (const each of out) takeOut(project, each);
    console.log(`\nWithout ${name}: the type check and the unit tests, in ${project}`);
    const ran = ['check', 'test'].every((script) => spawnSync('npm', ['run', script, '--silent'], { cwd: project, stdio: 'inherit' }).status === 0);
    console.log(ran ? `Without ${name}: passed.` : `Without ${name}: FAILED. The copy is left in ${project}.`);
    if (ran) rmSync(project, { recursive: true });
    else failed = true;
  }
  process.exit(failed ? 1 : 0);
}
