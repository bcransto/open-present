/**
 * The steps there are and the fields each takes, read from the type that
 * sets them out, `Step` in src/headless/steps.ts, with the words written
 * above each. So what the server checks a step against, and what it tells
 * Claude a step is, are the app's own and cannot drift from it: a step
 * added there is offered here with no change.
 *
 * The type is read by the TypeScript compiler when the server starts,
 * which costs it about half a second, rather than written out beforehand
 * into a file that could fall behind.
 *
 * Node runs this file as it is, with its types stripped, so it uses nothing
 * that needs compiling.
 */
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { understood } from './shape.ts';
import type { Shape } from './shape.ts';

/** One kind of step: its name, what it does, and the shape of a step of that kind. */
export interface StepKind {
  name: string;
  /** The words above it in `Step`. */
  about: string;
  /** The heading it is under there, such as `Pages`. */
  group: string;
  shape: Shape;
}

const root = fileURLToPath(new URL('..', import.meta.url));
const STEPS_FILE = `${root}src/headless/steps.ts`;

/** The words of a `/** ... *\/` comment, without its stars, as one paragraph. */
function wordsOf(comment: string): string {
  return comment
    .replace(/^\/\*\*|\*\/$/g, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\* ?/, '').trim())
    .filter((line) => line !== '')
    .join(' ');
}

/** Reads the kinds of step from `Step`, in the order it has them. */
export function readStepKinds(): StepKind[] {
  const config = ts.readConfigFile(`${root}tsconfig.json`, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  const program = ts.createProgram([STEPS_FILE], { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(STEPS_FILE)!;
  const declared = source.statements.find((statement): statement is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(statement) && statement.name.text === 'Step');
  if (!declared || !ts.isUnionTypeNode(declared.type)) throw new Error(`Step is not a list of kinds in ${STEPS_FILE}.`);

  /** The shape of a type, as JSON Schema. A type a step could not be sent as, from JSON, is refused. */
  function shapeOf(type: ts.Type, where: string): Shape {
    if (type.isUnion()) {
      const members = type.types.filter((member) => !(member.flags & ts.TypeFlags.Undefined));
      // true | false is how the compiler holds a boolean.
      const literals = members.filter((member) => member.flags & ts.TypeFlags.BooleanLiteral);
      const rest = members.filter((member) => !(member.flags & ts.TypeFlags.BooleanLiteral));
      const options = [...(literals.length === 2 ? [{ type: 'boolean' } as Shape] : literals.map((member) => shapeOf(member, where))), ...rest.map((member) => shapeOf(member, where))];
      if (options.length === 1) return options[0]!;
      if (options.every((option) => option.const !== undefined && typeof option.const === 'string')) return { enum: options.map((option) => option.const as string) };
      return { anyOf: options };
    }
    if (type.flags & ts.TypeFlags.String) return { type: 'string' };
    if (type.flags & ts.TypeFlags.Number) return { type: 'number' };
    if (type.flags & ts.TypeFlags.Boolean) return { type: 'boolean' };
    if (type.flags & ts.TypeFlags.Null) return { type: 'null' };
    if (type.isStringLiteral() || type.isNumberLiteral()) return { const: type.value };
    if (type.flags & ts.TypeFlags.BooleanLiteral) return { const: checker.typeToString(type) === 'true' };
    if (checker.isTupleType(type)) {
      const tuple = (type as ts.TypeReference).target as ts.TupleType;
      const places = checker.getTypeArguments(type as ts.TypeReference).map((place, index) => shapeOf(place, `${where}[${index}]`));
      const needed = tuple.elementFlags.filter((flag) => flag & ts.ElementFlags.Required).length;
      if (tuple.elementFlags.some((flag) => flag & ts.ElementFlags.Variable)) throw new Error(`${where} is a list with a part of no set length, which is not offered.`);
      const names = tuple.labeledElementDeclarations?.map((label) => (label && ts.isIdentifier(label.name) ? label.name.text : ''));
      return { type: 'array', prefixItems: places, minItems: needed, maxItems: places.length, ...(names?.every((name) => name !== '') ? { 'x-names': names } : {}) };
    }
    if (checker.isArrayType(type)) return { type: 'array', items: shapeOf(checker.getTypeArguments(type as ts.TypeReference)[0]!, `${where}[]`) };
    if (type.flags & ts.TypeFlags.Object && checker.getSignaturesOfType(type, ts.SignatureKind.Call).length === 0 && checker.getIndexInfosOfType(type).length === 0) {
      const properties: Record<string, Shape> = {};
      const required: string[] = [];
      for (const property of checker.getPropertiesOfType(type)) {
        const about = wordsOf(ts.displayPartsToString(property.getDocumentationComment(checker)));
        properties[property.name] = { ...shapeOf(checker.getTypeOfSymbol(property), `${where}.${property.name}`), ...(about ? { description: about } : {}) };
        if (!(property.flags & ts.SymbolFlags.Optional)) required.push(property.name);
      }
      return { type: 'object', properties, required, additionalProperties: false };
    }
    throw new Error(`${where} is a ${checker.typeToString(type)}, which a step cannot be sent as.`);
  }

  const kinds: StepKind[] = [];
  let group = '';
  let from = declared.type.pos;
  for (const member of declared.type.types) {
    // The words above a kind are between the one before it and the `|` that starts it.
    const text = source.text.slice(from, member.getStart());
    from = member.end;
    const heading = /\/\/ -+ (.+?) -+/.exec(text);
    if (heading) group = heading[1]!;
    const about = [...text.matchAll(/\/\*\*[\s\S]*?\*\//g)].map((comment) => wordsOf(comment[0])).join(' ');
    const shape = shapeOf(checker.getTypeFromTypeNode(member), 'Step');
    const name = shape.properties?.do?.const;
    if (typeof name !== 'string') throw new Error('A kind of step in Step has no "do".');
    const same = kinds.find((kind) => kind.name === name);
    // A step of two forms, such as a polygon by its corners or by its sides, is one kind that takes either.
    if (same) {
      same.shape = { anyOf: [...(same.shape.anyOf ?? [same.shape]), shape] };
      if (about) same.about = `${same.about} ${about}`.trim();
    } else kinds.push({ name, about, group, shape: understood(shape) });
  }
  return kinds;
}
